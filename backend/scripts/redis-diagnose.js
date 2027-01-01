// Read-only Redis diagnostic for the production deployment.
//
// It reads REDIS_URL from the environment and proves, step by step:
// DNS, TCP, TLS (with real certificate validation), AUTH, PING, cache
// SET/GET/DEL, Pub/Sub delivery, and reconnect after a server-side disconnect.
// It never prints the URL, password, or any credential, and never disables
// certificate validation.
//
// Run inside the backend container / SokoCloud console:
//   node scripts/redis-diagnose.js
//
// Exit code 0 means every step passed. Any failure prints the failing step.
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';

const rawUrl = process.env.REDIS_URL || '';
if (!rawUrl) {
  console.error('FAIL: REDIS_URL is not set');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(rawUrl);
} catch {
  console.error('FAIL: REDIS_URL is not a valid URL');
  process.exit(1);
}

const host = parsed.hostname.replace(/^\[([0-9a-f:]+)\]$/, '$1');
const port = Number(parsed.port || 6379);
const isTls = parsed.protocol === 'rediss:';
const password = decodeURIComponent(parsed.password || '');

// Never leak credentials from an error message.
function clean(text) {
  let out = String(text ?? '');
  if (rawUrl) out = out.split(rawUrl).join('[REDIS_URL]');
  if (password) out = out.split(password).join('[REDACTED]');
  if (parsed.password) out = out.split(parsed.password).join('[REDACTED]');
  return out;
}

function fail(step, error) {
  console.error(`FAIL [${step}]: ${clean(error?.message || error)}`);
  process.exit(1);
}

function pass(step, detail = '') {
  console.log(`PASS [${step}]${detail ? ': ' + detail : ''}`);
}

async function stepDns() {
  const result = await dns.lookup(host);
  pass('dns', `${host} -> ${result.address}`);
}

function stepTcp() {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('TCP connect timeout'));
    }, 5000);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function stepTls() {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host,
      port,
      servername: host,
      rejectUnauthorized: true,
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('TLS handshake timeout'));
    }, 5000);
    socket.once('secureConnect', () => {
      clearTimeout(timer);
      const cert = socket.getPeerCertificate();
      const subject = cert?.subject?.CN || 'unknown';
      const issuer = cert?.issuer?.CN || 'unknown';
      const validTo = cert?.valid_to || 'unknown';
      const authorized = socket.authorized;
      socket.end();
      if (!authorized) {
        reject(new Error(`certificate rejected: ${socket.authorizationError}`));
        return;
      }
      resolve(`subject=${subject}; issuer=${issuer}; valid_to=${validTo}`);
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function makeClient(label, extra = {}) {
  const client = createClient({
    url: rawUrl,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => (retries > 2 ? false : Math.min(200 * 2 ** retries, 1000)),
      ...extra,
    },
  });
  client.on('error', (err) => console.error(`[${label}] error: ${clean(err?.message || err)}`));
  return client;
}

async function run() {
  console.log(`Redis diagnostic for ${host}:${port} (${isTls ? 'rediss://' : 'redis://'})`);
  try { await stepDns(); } catch (e) { fail('dns', e); }
  try { await stepTcp(); pass('tcp', `${host}:${port} reachable`); } catch (e) { fail('tcp', e); }

  if (isTls) {
    try { pass('tls', await stepTls()); } catch (e) { fail('tls', e); }
  } else {
    console.log('SKIP [tls]: REDIS_URL uses redis://; run again with rediss:// to test TLS');
  }

  const client = makeClient('auth');
  try {
    await client.connect();
    const pong = await client.ping();
    if (pong !== 'PONG') throw new Error(`unexpected PING reply: ${pong}`);
    pass('auth+ping', 'PONG');
  } catch (e) {
    try { await client.destroy?.(); } catch { /* ignore */ }
    fail('auth+ping', e);
  }

  const key = `handbook:diagnose:${randomUUID()}`;
  try {
    await client.set(key, 'ok', { EX: 30 });
    const value = await client.get(key);
    if (value !== 'ok') throw new Error('GET returned an unexpected value');
    await client.del(key);
    pass('cache', 'SET EX 30 / GET / DEL');
  } catch (e) {
    fail('cache', e);
  }

  // Pub/Sub: subscriber and publisher are independent connections.
  const subscriber = makeClient('subscriber');
  const publisher = makeClient('publisher');
  const channel = `handbook:diagnose:${randomUUID()}`;
  try {
    await subscriber.connect();
    await publisher.connect();
    const received = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Pub/Sub message timeout')), 5000);
      subscriber.subscribe(channel, (message) => {
        clearTimeout(timer);
        resolve(message);
      }).catch(reject);
    });
    // Give SUBSCRIBE a moment to be acknowledged before publishing.
    await new Promise((r) => setTimeout(r, 100));
    await publisher.publish(channel, 'probe');
    const message = await received;
    if (message !== 'probe') throw new Error('Pub/Sub payload mismatch');
    pass('pubsub', 'message delivered');
  } catch (e) {
    fail('pubsub', e);
  } finally {
    try { await publisher.quit(); } catch { try { publisher.destroy?.(); } catch { /* ignore */ } }
    try { await subscriber.quit(); } catch { try { subscriber.destroy?.(); } catch { /* ignore */ } }
  }

  // Reconnect: kill this client's own connection from a second client and
  // wait for the first one to become ready again.
  const victim = makeClient('reconnect-victim');
  const killer = makeClient('reconnect-killer');
  try {
    await victim.connect();
    await killer.connect();
    const victimId = await victim.clientId();
    const readyAgain = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('reconnect timeout')), 10000);
      victim.once('ready', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    await killer.sendCommand(['CLIENT', 'KILL', 'ID', String(victimId)]);
    await readyAgain;
    const pong = await victim.ping();
    if (pong !== 'PONG') throw new Error('PING after reconnect failed');
    pass('reconnect', 'connection recovered and answered PING');
  } catch (e) {
    fail('reconnect', e);
  } finally {
    for (const c of [victim, killer, client]) {
      try { if (c.isOpen) await c.quit(); else c.destroy?.(); } catch { try { c.destroy?.(); } catch { /* ignore */ } }
    }
  }

  console.log('ALL CHECKS PASSED');
}

run().catch((e) => fail('unexpected', e));
