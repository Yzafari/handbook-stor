import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import {
  listSafetyMessagesHandler,
  listMySafetyMessagesHandler,
  approveSafetyMessageHandler,
  rejectSafetyMessageHandler,
  getSafetyVideoLikeHandler,
  setSafetyVideoLikeHandler,
  listSafetyVideoCommentsHandler,
  addSafetyVideoCommentHandler,
  sendBalePvHandler,
  getSafetyVideosFeedHandler,
  updateSafetyVideosFeedHandler,
  baleWebhookHandler,
} from '../controllers/safety.controller.js';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware.js';
import { requireFeature } from '../middlewares/feature-access.middleware.js';
import { FEATURES } from '../config/plan-features.js';
import { authorizeRoles } from '../middlewares/role.middleware.js';
import { safetyLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validation.middleware.js';
import { baleSafetyMessageSchema, userSafetyMessageSchema, safetyVideoLikeSchema, safetyVideoCommentSchema } from '../validators/safety.validator.js';
import * as userController from '../controllers/user.controller.js';
import { AppError } from '../utils/response.util.js';
import { UPLOADS_DIR } from '../config/paths.js';

const adminOnly = [authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN')];

const router = express.Router();

// ---------------------------------------------------------------------------
// Safety message -> Bale private message
// ---------------------------------------------------------------------------

const VIDEO_DIR = path.join(UPLOADS_DIR, 'safety');
fs.mkdirSync(VIDEO_DIR, { recursive: true });

const ALLOWED_VIDEO_MIME = new Map([
  ['video/mp4', '.mp4'],
  ['video/quicktime', '.mov'],
  ['video/webm', '.webm'],
  ['video/3gpp', '.3gp'],
  ['video/x-matroska', '.mkv'],
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, VIDEO_DIR),
    filename: (req, file, cb) => {
      const ext = ALLOWED_VIDEO_MIME.get(file.mimetype) || '.bin';
      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      cb(null, `safety-${suffix}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_VIDEO_MIME.has(file.mimetype)) {
      return cb(new AppError(400, 'VALIDATION_ERROR', 'فرمت ویدیو پشتیبانی نمی‌شود'));
    }
    cb(null, true);
  },
});

function uploadVideo(req, res, next) {
  upload.single('video')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof AppError) return next(err);
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'حجم ویدیو بیش از ۵۰ مگابایت است'
        : 'خطا در آپلود ویدیو';
      return next(new AppError(400, 'VALIDATION_ERROR', message));
    }
    return next(err);
  });
}

router.post(
  '/messages',
  authenticate,
  requireFeature(FEATURES.SAFETY),
  safetyLimiter,
  validate({ body: userSafetyMessageSchema }),
  userController.createSafetyMessage,
);

router.get(
  '/messages/mine',
  authenticate,
  requireFeature(FEATURES.SAFETY),
  listMySafetyMessagesHandler,
);

// Safety videos feed (static cached JSON, no video proxying).
router.get('/videos/feed', getSafetyVideosFeedHandler);
router.get('/safety-videos.json', getSafetyVideosFeedHandler);
router.put('/videos/feed', authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN'), updateSafetyVideosFeedHandler);

// Bale webhook receiver (no auth; Bale posts here).
router.post('/bale-webhook', baleWebhookHandler);

router.post(
  '/send-bale-pv',
  safetyLimiter,
  optionalAuthenticate,
  uploadVideo,
  validate({ body: baleSafetyMessageSchema }),
  sendBalePvHandler,
);

// ---------------------------------------------------------------------------
// Safety video likes & comments (server-synced)
// ---------------------------------------------------------------------------

router.get('/videos/:id/likes', optionalAuthenticate, getSafetyVideoLikeHandler);
router.post(
  '/videos/:id/like',
  authenticate,
  requireFeature(FEATURES.SAFETY),
  safetyLimiter,
  validate({ body: safetyVideoLikeSchema }),
  setSafetyVideoLikeHandler,
);
router.get('/videos/:id/comments', listSafetyVideoCommentsHandler);
router.post(
  '/videos/:id/comments',
  authenticate,
  requireFeature(FEATURES.SAFETY),
  safetyLimiter,
  validate({ body: safetyVideoCommentSchema }),
  addSafetyVideoCommentHandler,
);

// ---------------------------------------------------------------------------
// Admin review
// ---------------------------------------------------------------------------

router.get('/', ...adminOnly, listSafetyMessagesHandler);
router.patch('/:id/approve', ...adminOnly, approveSafetyMessageHandler);
router.patch('/:id/reject', ...adminOnly, rejectSafetyMessageHandler);

export default router;
