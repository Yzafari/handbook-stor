import { AbrovaPush } from '@abrova/push-node';
import logger from '../utils/logger.util.js';

let client = null;

function getClient() {
  if (client) return client;
  const apiKey = process.env.ABROVA_PUBLIC_KEY;
  const serverSecret = process.env.ABROVA_SERVER_SECRET;
  if (!apiKey || !serverSecret) {
    logger.warn('Abrova push not configured: missing ABROVA_PUBLIC_KEY or ABROVA_SERVER_SECRET');
    return null;
  }
  client = new AbrovaPush({ apiKey, serverSecret });
  return client;
}

// Central push sender. Never throws; logs safely (no secrets).
export async function sendPushToUsers(userIds, payload = {}) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map((id) => String(id)).filter(Boolean))];
  if (!ids.length) return { success: 0, failed: 0, skipped: ids.length };

  const abrova = getClient();
  if (!abrova) {
    return { success: 0, failed: 0, skipped: ids.length, reason: 'NOT_CONFIGURED' };
  }

  const { title, body, data = {}, severity = 'NORMAL', targetType = null, targetId = null, notificationId = null, type = 'GENERAL', sound, priority, channelId, badge, badgeAction } = payload;

  const pushData = {
    notificationId: notificationId != null ? String(notificationId) : null,
    type,
    targetType: targetType || type,
    targetId: targetId != null ? String(targetId) : null,
    severity,
    ...(data || {}),
  };

  let success = 0;
  let failed = 0;
  const errors = [];

  // Chunk to avoid overwhelming the SDK/network.
  const CHUNK = 50;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    // SDK has no bulk sendToUsers; send per user but await in parallel within chunk.
    const results = await Promise.allSettled(
      chunk.map((userId) =>
        abrova.push.sendToUser({
          userId,
          title,
          body,
          data: pushData,
          sound: sound || 'default',
          priority: priority || 'high',
          channelId: channelId || undefined,
          badge,
          badgeAction,
        }),
      ),
    );
    for (const r of results) {
      if (r.status === 'fulfilled') {
        const res = r.value || {};
        if (res.reason === 'no_recipients') {
          // Not a failure; just no device registered.
        }
        success += (res.success || 0);
        failed += (res.failed || 0);
      } else {
        failed += 1;
        errors.push(r.reason?.message || String(r.reason));
        logger.error('Abrova push send failed', { error: r.reason?.message });
      }
    }
  }

  if (errors.length) {
    logger.warn('Abrova push completed with errors', { errors: errors.slice(0, 5), success, failed });
  }
  return { success, failed };
}

export async function sendPushToUser(userId, payload) {
  return sendPushToUsers([userId], payload);
}

export default { sendPushToUsers, sendPushToUser };
