import prisma from '../config/database.js';
import logger from '../utils/logger.util.js';

// Record one passwordless login event for the admin panel. Logging is best
// effort and must never break the auth flow.
export async function recordLoginAttempt({
  identifier,
  phoneNumber,
  userId,
  action,
  outcome,
  reason,
  installationId,
  req,
} = {}) {
  try {
    await prisma.loginAttempt.create({
      data: {
        identifier: identifier ? String(identifier).slice(0, 191) : null,
        phoneNumber: phoneNumber ? String(phoneNumber).slice(0, 32) : null,
        userId: userId || null,
        action: action || 'UNKNOWN',
        outcome: outcome || 'FAILED',
        reason: reason || null,
        ip: req?.ip || null,
        userAgent: req?.headers?.['user-agent'] ? String(req.headers['user-agent']).slice(0, 1000) : null,
        installationId: installationId ? String(installationId).slice(0, 191) : null,
      },
    });
  } catch (err) {
    logger.warn('Login attempt log failed', { action, message: err?.message });
  }
}
