import { ok } from '../utils/response.util.js';
import { listSafetyMessages, moderateSafetyMessage } from '../services/safety.service.js';

/**
 * List safety messages awaiting review (optionally filtered by ?status=).
 */
export async function listSafetyMessagesHandler(req, res, next) {
  try {
    const messages = await listSafetyMessages(req.query);
    return ok(res, messages);
  } catch (error) {
    return next(error);
  }
}

/**
 * Approve a single safety message. Only the admin endpoint may change status.
 */
export async function approveSafetyMessageHandler(req, res, next) {
  try {
    const message = await moderateSafetyMessage(
      req.params.id,
      'APPROVED',
      req.user?.id,
      req.body?.reviewNote,
    );
    return ok(res, message);
  } catch (error) {
    return next(error);
  }
}

/**
 * Reject a single safety message.
 */
export async function rejectSafetyMessageHandler(req, res, next) {
  try {
    const message = await moderateSafetyMessage(
      req.params.id,
      'REJECTED',
      req.user?.id,
      req.body?.reviewNote,
    );
    return ok(res, message);
  } catch (error) {
    return next(error);
  }
}
