import prisma from '../config/database.js';
import logger from '../utils/logger.util.js';

// Returns the created notification, or null on failure (logged, never thrown).
// Optional second argument lets callers pass a Prisma transaction client.
// A duplicate `dedupeKey` is not an error: it returns null without logging.
export async function createNotification(
  { userId, type = 'INFO', title, body, subscriptionId = null, dedupeKey = null, campaignId = null, link = null, targetType = null, targetId = null, metadata = null, isRead = false },
  db = prisma,
) {
  try {
    const created = await db.notification.create({
      data: { userId, type, title, body, subscriptionId, dedupeKey, campaignId, link, targetType, targetId, metadata, isRead },
    });
    // Real-time: notify the target user's active connections.
    try {
      const { publishToUser } = await import('./realtime.service.js');
      publishToUser(userId, 'notification.created', { id: created.id, type, title, campaignId, link, targetType, targetId, isRead });
    } catch { /* realtime optional */ }
    return created;
  } catch (err) {
    if (err?.code === 'P2002' && dedupeKey) return null;
    logger.error('Create notification failed', { userId, type, error: err.message });
    return null;
  }
}