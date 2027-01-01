// Structural guard for the deployment topology: the two compose files, the
// certificate contract they mount, and the production URL rules in
// backend/src/config/env.js. It runs as part of `npm run check`, so a regression
// like pointing the backend at 127.0.0.1 or dropping OpenSearch TLS fails here
// instead of on a live deploy. No Docker daemon is required.
//
// Checks are structural on purpose: they read compose keys and values, run the
// certificate generator and inspect its output, resolve healthcheck URLs against
// the real route tables, and import env.js in a subprocess. Rewording a comment
// or an error message cannot break them.
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import YAML from 'yaml';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(backendRoot, '..');
const read = (relative) => fs.readFileSync(path.join(repoRoot, relative), 'utf8');

const mainCompose = YAML.parse(read('docker-compose.yml'));
const dcCompose = YAML.parse(read('docker-compose.datacenter.yml'));
const backendDockerfile = read('backend/Dockerfile');

const NETWORK = 'handbook_datacenter_net';
const CERT_DIR = 'certs';
// Files every consumer may mount; the generator must actually create all of them.
const REQUIRED_CERTS = [
  'root-ca.pem',
  'root-ca.key',
  'node.pem',
  'node-key.pem',
  'admin.pem',
  'admin-key.pem',
  'internal_users.yml',
];
const COMPOSES = [
  ['main', mainCompose],
  ['datacenter', dcCompose],
];
const CHECK_ADMIN_PASS = 'Deployment-Check-Pass-1!';

const failures = [];
let checks = 0;
const check = (condition, message) => {
  checks += 1;
  if (!condition) failures.push(message);
};
const envOf = (compose, service) => compose.services?.[service]?.environment ?? {};
const volumesOf = (compose, service) => (compose.services?.[service]?.volumes ?? []).map(String);
const urlOf = (value) => {
  try {
    return new URL(String(value));
  } catch {
    return null;
  }
};
const isEnvPlaceholder = (value) => /^\$\{[A-Za-z0-9_]+(?::[?-][^}]*)?\}$/.test(String(value));
const firstLine = (text) => String(text || '').trim().split('\n')[0] ?? '';
/** Splits a compose volume spec into host/container/mode. */
function parseVolume(spec) {
  const parts = String(spec).split(':');
  if (parts.length < 2) return null;
  return { host: parts[0], mode: parts[2] ?? null };
}
/** Parses a security-plugin DN list such as '["CN=admin"]'. */
function parseDnList(value) {
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
/** Collects every relative-URL environment entry across both compose files. */
function urlEntries() {
  const entries = [];
  for (const [label, compose] of COMPOSES) {
    for (const [service, config] of Object.entries(compose.services ?? {})) {
      for (const [key, value] of Object.entries(config.environment ?? {})) {
        if (!/_URL$/.test(key)) continue;
        const url = urlOf(value);
        if (url) entries.push({ label: `${label}/${service}`, key, url });
      }
    }
  }
  return entries;
}
/** Full paths mounted by app.use(prefix, router) in backend/src/app.js. */
function backendRoutePaths() {
  const appSource = read('backend/src/app.js');
  const importFiles = new Map();
  for (const [, variable, specifier] of appSource.matchAll(/import\s+(\w+)\s+from\s+'(\.\/routes\/[^']+)'/g)) {
    importFiles.set(variable, path.join(repoRoot, 'backend/src', specifier));
  }
  const paths = new Set();
  for (const [, prefix, variable] of appSource.matchAll(/app\.use\(\s*'([^']+)'\s*,\s*(\w+)\s*\)/g)) {
    const file = importFiles.get(variable);
    if (!file || !fs.existsSync(file)) continue;
    for (const [, routePath] of fs.readFileSync(file, 'utf8').matchAll(/router\.(?:get|post|put|patch|delete)\(\s*'([^']*)'/g)) {
      paths.add(path.posix.join(prefix, routePath));
    }
  }
  return paths;
}
/** URL paths the datacenter server answers (url.pathname === '<path>'). */
function datacenterRoutePaths() {
  return new Set([...read('datacenter/server.mjs').matchAll(/url\.pathname\s*===\s*'([^']+)'/g)].map(([, routePath]) => routePath));
}
function healthcheckUrl(service) {
  const test = service?.healthcheck?.test;
  const command = Array.isArray(test) ? test.join(' ') : String(test ?? '');
  return urlOf(command.match(/https?:\/\/[^\s'")]+/)?.[0]);
}

// --- shared network -----------------------------------------------------------------
check(dcCompose.networks?.[NETWORK]?.name === NETWORK, `datacenter: networks.${NETWORK} must be declared with an explicit name`);
for (const name of Object.keys(dcCompose.services ?? {})) {
  check((dcCompose.services[name].networks ?? []).includes(NETWORK), `datacenter/${name}: must join ${NETWORK}`);
}
// The main stack creates the shared network so a plain `docker compose up -d`
// works on a fresh host; the datacenter stack only attaches to it.
check(mainCompose.networks?.[NETWORK]?.external !== true, 'main: must create the datacenter network (external: true breaks `docker compose up -d` on a fresh host)');
check(mainCompose.networks?.[NETWORK]?.name === NETWORK, `main: network name must be ${NETWORK}`);
check(dcCompose.networks?.[NETWORK]?.external === true, 'datacenter: must attach to the network created by the main stack');
// Both files must use the same network key, because Compose stores the key in the
// com.docker.compose.network label and rejects a network whose label differs.
check((mainCompose.services?.backend?.networks ?? []).includes(NETWORK), `main/backend: must join the ${NETWORK} network`);

// --- internal service addressing ----------------------------------------------------
const backendEnv = envOf(mainCompose, 'backend');
check(backendEnv.DATACENTER_URL === 'http://document-storage:8081', 'main/backend: DATACENTER_URL must be http://document-storage:8081');
check(backendEnv.OPENSEARCH_URL === 'https://opensearch:9200', 'main/backend: OPENSEARCH_URL must be https://opensearch:9200');
for (const key of ['DATACENTER_URL', 'OPENSEARCH_URL']) {
  check(!String(backendEnv[key]).includes('${'), `main/backend: ${key} must be fixed, not interpolated from .env`);
}
check(backendEnv.NODE_EXTRA_CA_CERTS === '/usr/share/handbook-certs/root-ca.pem', 'main/backend: must trust the generated CA');

for (const worker of ['document-index-worker', 'ocr-worker']) {
  const env = envOf(dcCompose, worker);
  check(env.DATACENTER_URL === 'http://document-storage:8081', `${worker}: DATACENTER_URL must use the service name on port 8081`);
  check(env.OPENSEARCH_URL === 'https://opensearch:9200', `${worker}: OPENSEARCH_URL must use TLS`);
  check(/^rediss:\/\/:.*@redis:6379$/.test(String(env.REDIS_URL)), `${worker}: REDIS_URL must be a rediss:// URL with credentials`);
  check(env.NODE_EXTRA_CA_CERTS === '/usr/share/handbook-certs/root-ca.pem', `${worker}: must trust the generated CA`);
}

// No service may address another service through loopback.
for (const entry of urlEntries()) {
  const loopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(entry.url.hostname);
  check(!loopback, `${entry.label}: ${entry.key} must not point at loopback inside a container`);
}

// --- OpenSearch TLS + authentication -------------------------------------------------
const osEnv = envOf(dcCompose, 'opensearch');
const ADMIN_PASSWORD_VAR = 'OPENSEARCH_INITIAL_ADMIN_PASSWORD';
check(osEnv['plugins.security.disabled'] === 'false', 'opensearch: the security plugin must be enabled');
check(!('DISABLE_SECURITY_PLUGIN' in osEnv), 'opensearch: DISABLE_SECURITY_PLUGIN must not be set');
check(osEnv.DISABLE_INSTALL_DEMO_CONFIG === 'true', 'opensearch: the demo installer must stay disabled');
check(!(ADMIN_PASSWORD_VAR in osEnv), `opensearch: ${ADMIN_PASSWORD_VAR} is inert here and must not be set`);
check(osEnv['plugins.security.ssl.http.enabled'] === 'true', 'opensearch: HTTPS must be enabled on the REST port');
// The password variable is what matters; the :? hint text is free to change.
check(/^\$\{OPENSEARCH_ADMIN_PASS(?::[?-][^}]*)?\}$/.test(String(osEnv.OPENSEARCH_PASSWORD)), 'opensearch: the healthcheck password must come from OPENSEARCH_ADMIN_PASS');

const osVolumes = volumesOf(dcCompose, 'opensearch').map(parseVolume).filter(Boolean);
check(osVolumes.some(volume => volume.host === `./${CERT_DIR}`), 'opensearch: the certificate directory must be mounted');
check(osVolumes.some(volume => path.basename(volume.host) === 'internal_users.yml' && volume.mode === 'ro'), 'opensearch: internal_users.yml must be mounted read-only');
check((dcCompose.services.opensearch.ports ?? []).every(port => String(port).startsWith('127.0.0.1:')), 'opensearch: the published port must stay bound to loopback');

// --- Redis TLS ----------------------------------------------------------------------
const redisCommand = (dcCompose.services.redis.command ?? []).map(String);
const flagValue = (flag) => redisCommand[redisCommand.indexOf(flag) + 1];
check(flagValue('--port') === '0', 'redis: the plaintext listener must be closed (--port 0)');
check(flagValue('--tls-port') === '6379', 'redis: TLS must serve on 6379');
check(isEnvPlaceholder(flagValue('--requirepass')), 'redis: --requirepass must come from the environment');
check(volumesOf(dcCompose, 'redis').map(parseVolume).filter(Boolean).some(volume => volume.host === `./${CERT_DIR}`), 'redis: the certificate directory must be mounted');

// --- certificate contract: generate the PKI and inspect the real output ---------------
/** Subject CN of a PEM certificate, or null. */
function certificateCn(file) {
  const result = spawnSync('openssl', ['x509', '-in', file, '-noout', '-subject'], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  return result.stdout.match(/CN\s*=\s*([^,\n/]+)/)?.[1] ?? null;
}

let generatedFiles = [];
const tlsHosts = new Set(
  urlEntries()
    .filter(entry => ['https:', 'rediss:'].includes(entry.url.protocol))
    .map(entry => entry.url.hostname)
    .filter(host => Object.keys(dcCompose.services ?? {}).includes(host)),
);

// deploy/generate-certs.sh is POSIX-only (process substitution, /dev/fd), so the
// PKI contract is verified on Linux (CI); Windows dev machines skip that part.
if (process.platform === 'win32') {
  console.log('DEPLOYMENT CHECK: PKI generation skipped on Windows (Linux-only deploy script).');
} else {
const opensslAvailable = spawnSync('openssl', ['version'], { encoding: 'utf8' }).status === 0;
check(opensslAvailable, 'openssl must be installed to verify the certificate contract');
if (opensslAvailable) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'handbook-deploy-check-'));
  const certDir = path.join(tmpRoot, CERT_DIR);
  try {
    const generated = spawnSync('bash', ['deploy/generate-certs.sh'], {
      cwd: repoRoot,
      env: { ...process.env, CERTS_DIR: certDir, OPENSEARCH_ADMIN_PASS: CHECK_ADMIN_PASS },
      encoding: 'utf8',
    });
    if (generated.status !== 0) {
      check(false, `deploy/generate-certs.sh failed: ${firstLine(generated.stderr) || firstLine(generated.stdout) || 'no output'}`);
    } else {
      generatedFiles = fs.readdirSync(certDir);
      for (const file of REQUIRED_CERTS) {
        check(generatedFiles.includes(file), `generate-certs.sh did not produce ${file}, which the compose files may mount`);
      }

      // The admin password must be the bcrypt hash of OPENSEARCH_ADMIN_PASS.
      const users = fs.readFileSync(path.join(certDir, 'internal_users.yml'), 'utf8');
      const hash = users.match(/hash:\s*"([^"]+)"/)?.[1] ?? '';
      check(/^\$2[aby]\$/.test(hash), 'internal_users.yml must hold a bcrypt hash for the admin user');
      check(hash !== '' && bcrypt.compareSync(CHECK_ADMIN_PASS, hash), 'the admin hash must verify against OPENSEARCH_ADMIN_PASS');

      // Every TLS hostname the stack uses must be covered by the node certificate.
      const san = spawnSync('openssl', ['x509', '-in', path.join(certDir, 'node.pem'), '-noout', '-ext', 'subjectAltName'], { encoding: 'utf8' }).stdout;
      const dnsNames = new Set([...san.matchAll(/DNS:([^,\s]+)/g)].map(([, name]) => name));
      const ipAddresses = new Set([...san.matchAll(/IP Address:([^,\s]+)/g)].map(([, ip]) => ip));
      for (const host of tlsHosts) check(dnsNames.has(host), `node.pem must cover ${host}, which clients connect to`);
      check(dnsNames.has('localhost') || ipAddresses.has('127.0.0.1'), 'node.pem must cover localhost/127.0.0.1 for the container healthchecks');

      // The security plugin only accepts certificates whose CN it was told about.
      const nodeCn = certificateCn(path.join(certDir, 'node.pem'));
      const adminCn = certificateCn(path.join(certDir, 'admin.pem'));
      check((parseDnList(osEnv['plugins.security.nodes_dn']) ?? []).includes(`CN=${nodeCn}`), `nodes_dn must list the node certificate CN (${nodeCn})`);
      check((parseDnList(osEnv['plugins.security.authcz.admin_dn']) ?? []).includes(`CN=${adminCn}`), `admin_dn must list the admin certificate CN (${adminCn})`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}
}

// Every file mount out of certs/ must name a file the generator produced.
for (const [label, compose] of COMPOSES) {
  for (const [service, config] of Object.entries(compose.services ?? {})) {
    for (const volume of (config.volumes ?? []).map(parseVolume).filter(Boolean)) {
      if (!volume.host.includes(CERT_DIR)) continue;
      check(volume.mode === 'ro', `${label}/${service}: the certificate mount ${volume.host} must be read-only`);
      const file = path.basename(volume.host);
      if (file === CERT_DIR) continue;
      check(generatedFiles.length === 0 || generatedFiles.includes(file), `${label}/${service}: mounts ${file}, which deploy/generate-certs.sh does not create`);
    }
  }
}
// Every .pem path handed to a service must be one of those generated files.
for (const [service, value] of Object.entries(osEnv)) {
  if (!value || !String(value).includes('.pem')) continue;
  const file = path.basename(String(value));
  check(generatedFiles.length === 0 || generatedFiles.includes(file), `opensearch: ${service} points at ${file}, which deploy/generate-certs.sh does not create`);
}

// --- no literal credentials -----------------------------------------------------------
// Values are inspected structurally: a credential-looking key must hold an env
// placeholder, so `${X:?X}` inside a URL is not mistaken for a literal secret.
const CREDENTIAL_KEY = /(PASSWORD|SECRET|TOKEN|_PASS)$/i;
for (const [label, compose] of COMPOSES) {
  for (const [service, config] of Object.entries(compose.services ?? {})) {
    for (const [key, value] of Object.entries(config.environment ?? {})) {
      if (!CREDENTIAL_KEY.test(key) || value === '') continue;
      check(isEnvPlaceholder(value), `${label}/${service}: ${key} must be an env placeholder, not a literal value`);
    }
  }
}

// --- env.js agrees with the topology (behavioural, not source text) -------------------
// A complete production environment; only DATACENTER_URL varies per probe.
const productionEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:pass@postgres:5432/db',
  JWT_ACCESS_SECRET: 'deployment-check-secret-deployment-check-secret',
  ENCRYPTION_KEY: 'b'.repeat(64),
  PAYMENT_WEBHOOK_SECRET: 'deployment-check-webhook-secret',
  DATACENTER_SIGNING_SECRET: 'deployment-check-signing-secret-0001',
  DATACENTER_INTERNAL_TOKEN: 'deployment-check-datacenter-token',
  DATACENTER_PUBLIC_URL: 'https://docs.example.com',
  ZARINPAL_MERCHANT_ID: '11111111-1111-1111-1111-111111111111',
  ZARINPAL_SANDBOX: 'false',
  ZARINPAL_CALLBACK_URL: 'https://app.example.com/api/payment/verify',
  COOKIE_SECURE: 'true',
  FRONTEND_URL: 'https://app.example.com',
  CORS_ORIGINS: 'https://app.example.com',
  APP_BASE_URL: 'https://api.example.com',
  REDIS_URL: 'rediss://:password@redis:6379',
  OPENSEARCH_USERNAME: 'admin',
  OPENSEARCH_PASSWORD: 'DeploymentCheckPass1!',
  OPENSEARCH_URL: 'https://opensearch:9200',
  BALE_WEBHOOK_SECRET: 'deployment-check-bale-webhook-secret',
};
// The module URL is passed in, not written into the -e string, so the relative
// import scan in check-project.js does not try to resolve it from scripts/.
const envModuleUrl = pathToFileURL(path.join(backendRoot, 'src/config/env.js')).href;
const acceptCache = new Map();
const envAccepts = (datacenterUrl) => {
  if (!acceptCache.has(datacenterUrl)) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', 'await import(process.env.ENV_MODULE_URL);'], {
      cwd: backendRoot,
      env: { ...process.env, ...productionEnv, DATACENTER_URL: datacenterUrl, ENV_MODULE_URL: envModuleUrl },
      encoding: 'utf8',
      timeout: 20_000,
    });
    acceptCache.set(datacenterUrl, result.status === 0);
  }
  return acceptCache.get(datacenterUrl);
};

// The stack has exactly one plain-HTTP service URL (document-storage); it is
// repeated across services, so compare unique targets.
const plainHttp = urlEntries().filter(entry => entry.url.protocol === 'http:');
for (const entry of plainHttp) {
  check(envAccepts(entry.url.href), `${entry.label}: ${entry.key} (${entry.url.href}) is rejected by env.js in production`);
}
const uniquePlainHttp = new Set(plainHttp.map(entry => entry.url.href));
check(uniquePlainHttp.size === 1, `exactly one distinct plain-HTTP service URL is expected (found: ${[...uniquePlainHttp].join(', ') || 'none'})`);
for (const rejected of ['http://127.0.0.1:8081', 'http://localhost:8081', 'http://document-storage.evil:8081', 'http://opensearch:9200']) {
  check(!envAccepts(rejected), `env.js must still reject ${rejected} in production`);
}

// --- startup ordering ----------------------------------------------------------------
check(mainCompose.services.frontend?.depends_on?.backend?.condition === 'service_healthy', 'main/frontend: must wait for a healthy backend');
check(mainCompose.services.backend?.depends_on?.postgres?.condition === 'service_healthy', 'main/backend: must wait for a healthy postgres');

const backendHealthcheck = healthcheckUrl(mainCompose.services.backend)
  ?? urlOf(backendDockerfile.replace(/\\\r?\n/g, ' ').match(/^HEALTHCHECK[^\n]*?(https?:\/\/\S+)/m)?.[1]);
check(backendHealthcheck !== null, 'backend: no healthcheck URL found, so frontend depends_on service_healthy cannot pass');
if (backendHealthcheck) {
  const routes = backendRoutePaths();
  check(routes.has(backendHealthcheck.pathname), `backend healthcheck path ${backendHealthcheck.pathname} is not a mounted route (known: ${[...routes].slice(0, 6).join(', ')}…)`);
}

const storageHealthcheck = healthcheckUrl(dcCompose.services['document-storage']);
check(storageHealthcheck !== null, 'document-storage: no healthcheck URL found');
if (storageHealthcheck) {
  const routes = datacenterRoutePaths();
  check(routes.has(storageHealthcheck.pathname), `document-storage healthcheck path ${storageHealthcheck.pathname} is not served (known: ${[...routes].join(', ') || 'none'})`);
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`DEPLOYMENT CHECK FAILED: ${failure}\n`);
  process.exit(1);
}
console.log(`Deployment config check passed (${checks} invariants).`);
