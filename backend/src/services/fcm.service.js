import { env } from '../config/env.js';
import logger from '../utils/logger.util.js';

const MAX_TOKENS_PER_REQUEST = 500;

let messaging = null;
let initAttempted = false;
let initError = null;

function readServiceAccount() {
  const rawBase64 = String(env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim();
  const rawJson = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawBase64) {
    const decoded = Buffer.from(rawBase64, 'base64').toString('utf8');
    return JSON.parse(decoded);
  }
  if (rawJson) return JSON.parse(rawJson);
  return null;
}

async function getMessagingClient() {
  if (initAttempted) return messaging;
  initAttempted = true;
  try {
    const serviceAccount = readServiceAccount();
    if (!serviceAccount) return null;
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('Firebase service account is missing required fields');
    }
    const { initializeApp, getApps, getApp, cert } = await import('firebase-admin/app');
    const { getMessaging } = await import('firebase-admin/messaging');
    const app = getApps().length ? getApp() : initializeApp({ credential: cert(serviceAccount) });
    messaging = getMessaging(app);
    return messaging;
  } catch (error) {
    initError = error?.message || 'Firebase initialization failed';
    logger.error('FCM initialization failed', { error: initError });
    messaging = null;
    return null;
  }
}

export function getFcmStatus() {
  const hasConfig = Boolean(String(env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim() || String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim());
  if (!hasConfig) return { configured: false, reason: 'FCM_NOT_CONFIGURED' };
  if (initError) return { configured: false, reason: 'FCM_INVALID_CONFIG' };
  return { configured: true, reason: null };
}

export function resetFcmForTests() {
  messaging = null;
  initAttempted = false;
  initError = null;
}

export function classifyFcmError(error) {
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token')) {
    return 'invalid_token';
  }
  if (code.includes('invalid-argument') && message.includes('token')) return 'invalid_token';
  if (
    code.includes('mismatched-credential')
    || code.includes('authentication-error')
    || code.includes('invalid-package-name')
    || code.includes('third-party-auth-error')
  ) {
    return 'config';
  }
  if (
    code.includes('server-unavailable')
    || code.includes('internal-error')
    || code.includes('quota-exceeded')
    || code.includes('message-rate-exceeded')
    || code.includes('device-message-rate-exceeded')
    || code.includes('unknown-error')
  ) {
    return 'transient';
  }
  return 'permanent';
}

const SENSITIVE_KEY = /(nonce|challenge|hash|signature|token|jwt|otp|password|secret|email|phone|pii)/i;
function isSensitiveValue(value) {
  return typeof value === 'string' && /(nonce|challenge|hash|signature|token|jwt|otp|password)/i.test(value);
}
function buildMessage({ tokens, title, body, data = {}, link = null, frontendUrl = '' }) {
  const stringData = {};
  for (const [key, value] of Object.entries(data)) {
    if (SENSITIVE_KEY.test(String(key))) continue;
    if (value === undefined || value === null) continue;
    const str = String(value);
    if (isSensitiveValue(str)) continue;
    stringData[key] = str;
  }
  const message = {
    tokens,
    notification: { title, body },
    data: stringData,
    android: {
      priority: 'high',
      notification: { channelId: 'default' },
    },
  };
  if (link) {
    const absolute = /^https?:\/\//i.test(link)
      ? link
      : `${String(frontendUrl || '').replace(/\/+$/, '')}${link.startsWith('/') ? '' : '/'}${link}`;
    message.webpush = {
      fcmOptions: { link: absolute },
      notification: { title, body },
    };
  }
  return message;
}

/**
 * Sends one multicast batch (chunked at 500 tokens). Returns results aligned
 * with the input token order. Never claims delivery to a device.
 */
export async function sendFcmBatch({ tokens, title, body, data = {}, link = null, frontendUrl = '' }) {
  if (!Array.isArray(tokens) || tokens.length === 0) return { configured: true, results: [] };
  const client = await getMessagingClient();
  if (!client) {
    return { configured: false, reason: getFcmStatus().reason, results: [] };
  }
  const results = [];
  for (let offset = 0; offset < tokens.length; offset += MAX_TOKENS_PER_REQUEST) {
    const chunk = tokens.slice(offset, offset + MAX_TOKENS_PER_REQUEST);
    const response = await client.sendEachForMulticast(buildMessage({ tokens: chunk, title, body, data, link, frontendUrl }));
    for (let index = 0; index < chunk.length; index += 1) {
      const item = response.responses?.[index];
      if (item?.success) {
        results.push({ token: chunk[index], success: true, messageId: item.messageId || null, errorCode: null, kind: null });
      } else {
        const errorCode = item?.error?.code || 'messaging/unknown-error';
        results.push({
          token: chunk[index],
          success: false,
          messageId: null,
          errorCode,
          kind: classifyFcmError(item?.error),
        });
      }
    }
  }
  return { configured: true, results };
}
