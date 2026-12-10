// Structural guard for the nginx layer. It runs as part of `npm run check` and
// protects the settings that are easy to lose in a refactor: the split upload
// envelope (a small server default, large limits only on upload locations), the
// security headers, the fact that the SPA server stays plain HTTP, and that only
// the TLS terminator sends HSTS.
//
// The values below are policy, not cosmetics: change them here when you change
// them on purpose. Header checks look at directive semantics (CSP must keep
// script-src 'self' and no wildcard) rather than whole-string equality, so
// adding a legitimate directive does not fail the build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SPA_CONFIG = 'frontend/nginx.conf';
const SPA_IMAGE = 'frontend/Dockerfile';
const TLS_CONFIG = 'deploy/nginx/api.conf.example';

// Every route is capped at 2 MB; only the upload locations raise it. This keeps
// unauthenticated JSON endpoints from buffering a 100 MB body at the edge.
const SERVER_LIMIT = '2m';
const UPLOAD_LIMIT = '110m';
const AVATAR_LIMIT = '3m';
const SCOPED_LIMITS = new Map([
  ['^~ /api/v1/documents', UPLOAD_LIMIT],
  ['^~ /api/v1/ocr', UPLOAD_LIMIT],
  ['^~ /api/v1/market', UPLOAD_LIMIT],
  ['^~ /api/users/me/avatar', AVATAR_LIMIT],
  ['^~ /api/v1/users/me/avatar', AVATAR_LIMIT],
]);
const UPLOAD_TIMEOUT = '300s';
const REQUIRED_HEADERS = ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy'];

/** Brace- and quote-aware tokenizer: block openers are emitted as directives. */
export function parseNginx(text) {
  const directives = [];
  const stack = [];
  let token = '';
  let quote = null;
  let index = 0;
  const flush = () => {
    const trimmed = token.trim();
    token = '';
    if (!trimmed) return;
    const parts = trimmed.split(/\s+/);
    directives.push({ name: parts[0], args: parts.slice(1).join(' '), depth: stack.length, block: [...stack] });
  };
  while (index < text.length) {
    const char = text[index];
    if (quote) {
      if (char === quote) quote = null;
      else token += char;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      index += 1;
      continue;
    }
    if (char === '#') {
      while (index < text.length && text[index] !== '\n') index += 1;
      continue;
    }
    if (char === ';') {
      flush();
      index += 1;
      continue;
    }
    if (char === '{') {
      const opener = token.trim().split(/\s+/)[0];
      flush();
      if (opener) stack.push(opener);
      index += 1;
      continue;
    }
    if (char === '}') {
      flush();
      stack.pop();
      index += 1;
      continue;
    }
    token += char;
    index += 1;
  }
  return directives;
}

const failures = [];
let checks = 0;
const check = (condition, message) => {
  checks += 1;
  if (!condition) failures.push(message);
};

const spa = parseNginx(fs.readFileSync(path.join(repoRoot, SPA_CONFIG), 'utf8'));
const spaDockerfile = fs.readFileSync(path.join(repoRoot, SPA_IMAGE), 'utf8');
// The container must start even when the host panel leaves BACKEND_ORIGIN unset
// or empty, otherwise every request 502s behind a crash loop.
const SPA_GUARD = 'frontend/docker-entrypoint.d/10-backend-origin.sh';
const guardPath = path.join(repoRoot, SPA_GUARD);
const spaGuard = fs.existsSync(guardPath) ? fs.readFileSync(guardPath, 'utf8') : '';
const tls = parseNginx(fs.readFileSync(path.join(repoRoot, TLS_CONFIG), 'utf8'));
const named = (directives, name, depth) => directives.filter(entry => entry.name === name && (depth === undefined || entry.depth === depth));
const headerValue = (directives, header, depth = 1) => named(directives, 'add_header', depth).find(entry => entry.args.startsWith(`${header} `))?.args.slice(header.length + 1) ?? null;
const hasHeader = (directives, header, depth = 1) => headerValue(directives, header, depth) !== null;

/** client_max_body_size directly inside the named top-level location, if any. */
const locationLimit = (directives, target) => {
  const start = directives.findIndex(entry => entry.name === 'location' && entry.depth === 1 && entry.args === target);
  if (start === -1) return null;
  for (let index = start + 1; index < directives.length && directives[index].depth > 1; index += 1) {
    if (directives[index].name === 'client_max_body_size') return directives[index].args;
  }
  return null;
};

// --- SPA server (plain HTTP behind the terminator) ------------------------------------
check(!named(spa, 'http').length, `${SPA_CONFIG}: must stay a conf.d include without an http{} wrapper`);
check(named(spa, 'server', 0).length === 1, `${SPA_CONFIG}: exactly one top-level server block expected`);
check(!spa.some(entry => entry.name === 'ssl' || (entry.name === 'listen' && entry.args.includes('443'))), `${SPA_CONFIG}: no TLS directives - TLS is terminated upstream`);
// HSTS from a plain-HTTP server would pin a policy the operator never chose and
// can lock users out if the host is reached without TLS during a rollout.
check(!spa.some(entry => entry.name === 'add_header' && entry.args.startsWith('Strict-Transport-Security ')), `${SPA_CONFIG}: HSTS must only be sent by the TLS terminator, never by this server`);

// Small default for every route; only the upload locations opt into the big
// envelope. Scoping is expected here, not forbidden.
const serverLimits = named(spa, 'client_max_body_size', 1);
check(serverLimits.length === 1 && serverLimits[0].args === SERVER_LIMIT, `${SPA_CONFIG}: server-level client_max_body_size must be ${SERVER_LIMIT}`);
check(named(spa, 'client_max_body_size', 0).length === 0, `${SPA_CONFIG}: client_max_body_size must live inside the server block`);

for (const [target, limit] of SCOPED_LIMITS) {
  check(locationLimit(spa, target) === limit, `${SPA_CONFIG}: ${target} must set client_max_body_size ${limit}`);
}

const scopedOutsideAllowlist = spa
  .filter(entry => entry.name === 'location' && entry.depth === 1)
  .filter(entry => locationLimit(spa, entry.args) !== null && !SCOPED_LIMITS.has(entry.args))
  .map(entry => entry.args);
check(scopedOutsideAllowlist.length === 0, `${SPA_CONFIG}: client_max_body_size is only allowed in the configured upload locations (found: ${scopedOutsideAllowlist.join(', ')})`);
check(named(spa, 'client_body_timeout').some(entry => entry.args === UPLOAD_TIMEOUT), `${SPA_CONFIG}: client_body_timeout ${UPLOAD_TIMEOUT}`);
check(named(spa, 'proxy_read_timeout').length > 0 && named(spa, 'proxy_read_timeout').every(entry => entry.args === UPLOAD_TIMEOUT), `${SPA_CONFIG}: every proxy_read_timeout must be ${UPLOAD_TIMEOUT}`);
check(named(spa, 'proxy_send_timeout').length > 0 && named(spa, 'proxy_send_timeout').every(entry => entry.args === UPLOAD_TIMEOUT), `${SPA_CONFIG}: every proxy_send_timeout must be ${UPLOAD_TIMEOUT}`);

for (const header of REQUIRED_HEADERS) {
  check(hasHeader(spa, header), `${SPA_CONFIG}: missing ${header} at server level`);
}

const spaCsp = headerValue(spa, 'Content-Security-Policy') ?? '';
check(/script-src [^;]*'self'/.test(spaCsp), `${SPA_CONFIG}: CSP must keep script-src 'self'`);
check(!/script-src[^;]*(unsafe-inline|unsafe-eval)/.test(spaCsp), `${SPA_CONFIG}: CSP must not allow inline or evaluated scripts`);
check(!/\*/.test(spaCsp), `${SPA_CONFIG}: CSP must not use a wildcard source`);
check(/connect-src [^;]*'self'/.test(spaCsp), `${SPA_CONFIG}: CSP connect-src must include 'self' (the API is same-origin)`);
for (const directive of ['frame-ancestors', 'base-uri', 'form-action', 'object-src']) {
  check(new RegExp(`${directive} [^;]+`).test(spaCsp), `${SPA_CONFIG}: CSP must keep ${directive}`);
}

// An add_header inside a location replaces the inherited ones, so the health
// endpoint must not silently drop the security headers the rest of the site has.
const healthz = spa.filter(entry => entry.name === 'location' && entry.args === '= /healthz');
check(healthz.length === 1, `${SPA_CONFIG}: the = /healthz location is required by the container healthcheck`);

// The upstream is the placeholder the container entrypoint substitutes, never a
// literal URL: compose keeps backend:3000 as the default value in the image, and
// a PaaS host overrides BACKEND_ORIGIN with the API's public origin.
const UPSTREAM = '$BACKEND_ORIGIN';
const apiProxyPasses = named(spa, 'proxy_pass');
check(apiProxyPasses.length > 0, `${SPA_CONFIG}: /api must be proxied to the backend`);
check(apiProxyPasses.every(entry => entry.args === UPSTREAM), `${SPA_CONFIG}: every proxy_pass must be ${UPSTREAM} (no path, no trailing slash)`);
check(spaDockerfile.includes('BACKEND_ORIGIN=http://backend:3000'), `${SPA_IMAGE}: must default BACKEND_ORIGIN to http://backend:3000 for the compose topology`);
check(spaDockerfile.includes('/etc/nginx/templates/default.conf.template'), `${SPA_IMAGE}: nginx.conf must be rendered as a template so BACKEND_ORIGIN reaches it`);
check(spaGuard !== '', `${SPA_GUARD}: the BACKEND_ORIGIN guard script is required`);
check(spaGuard.includes('BACKEND_ORIGIN:-') && spaGuard.includes('http://backend:3000'), `${SPA_GUARD}: must fall back to http://backend:3000 when the value is empty`);
check(spaGuard.includes('${BACKEND_ORIGIN%/}'), `${SPA_GUARD}: must strip a trailing slash before nginx reads the config`);
check(spaDockerfile.includes('COPY docker-entrypoint.d/ /docker-entrypoint.d/'), `${SPA_IMAGE}: the guard script must be copied into the image`);
check(named(spa, 'proxy_hide_header').some(entry => entry.args === 'Content-Security-Policy'), `${SPA_CONFIG}: the upstream CSP must be hidden so one policy reaches the browser`);
check(named(spa, 'proxy_hide_header').some(entry => entry.args === 'Strict-Transport-Security'), `${SPA_CONFIG}: the upstream HSTS must be hidden - the terminator owns that policy`);

// --- TLS terminator -------------------------------------------------------------------
check(named(tls, 'server', 0).length === 2, `${TLS_CONFIG}: the api and files server blocks are both expected`);
check(named(tls, 'listen').length > 0 && named(tls, 'listen').every(entry => entry.args.startsWith('443 ssl')), `${TLS_CONFIG}: every listener must be 443 ssl`);
check(named(tls, 'ssl_protocols').length === named(tls, 'server', 0).length, `${TLS_CONFIG}: every server must pin ssl_protocols`);
check(named(tls, 'ssl_protocols').every(entry => !/TLSv1(\s|1)(?!\.)/.test(entry.args) && entry.args.includes('TLSv1.2')), `${TLS_CONFIG}: only TLS 1.2+ may be enabled`);
check(named(tls, 'client_max_body_size').filter(entry => entry.args === UPLOAD_LIMIT).length === named(tls, 'server', 0).length, `${TLS_CONFIG}: ${UPLOAD_LIMIT} upload envelope on every server`);
check(named(tls, 'client_body_timeout').every(entry => entry.args === UPLOAD_TIMEOUT) && named(tls, 'client_body_timeout').length > 0, `${TLS_CONFIG}: client_body_timeout ${UPLOAD_TIMEOUT}`);
check(named(tls, 'add_header', 1).filter(entry => entry.args.startsWith('Strict-Transport-Security ')).length === named(tls, 'server', 0).length, `${TLS_CONFIG}: HSTS belongs on every TLS server`);
check(named(tls, 'upstream', 0).length === 2 && named(tls, 'keepalive').length === 2, `${TLS_CONFIG}: both upstreams must keep their keepalive pool`);
check(named(tls, 'proxy_hide_header').some(entry => entry.args === 'Strict-Transport-Security'), `${TLS_CONFIG}: the upstream HSTS must be hidden so this policy wins`);
for (const header of REQUIRED_HEADERS) {
  check(hasHeader(tls, header), `${TLS_CONFIG}: missing ${header} on the TLS server`);
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`NGINX CHECK FAILED: ${failure}\n`);
  process.exit(1);
}
console.log(`Nginx config check passed (${checks} invariants).`);
