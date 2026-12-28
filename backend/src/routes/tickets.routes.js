import { Router } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'node:path';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware.js';
import { authLimiter } from '../middlewares/rateLimit.middleware.js';
import { UPLOADS_DIR } from '../config/paths.js';
import { AppError } from '../utils/response.util.js';
import * as controller from '../controllers/ticket.controller.js';

const router = Router();

// Attachment upload for ticket messages (max 5 MB, common document/image types).
const TICKET_UPLOAD_DIR = path.join(UPLOADS_DIR, 'tickets');
fs.mkdirSync(TICKET_UPLOAD_DIR, { recursive: true });

const ALLOWED_TICKET_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['application/pdf', '.pdf'],
  ['text/plain', '.txt'],
  ['application/msword', '.doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
  ['application/vnd.ms-excel', '.xls'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
  ['application/zip', '.zip'],
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, TICKET_UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = ALLOWED_TICKET_MIME.get(file.mimetype) || path.extname(file.originalname || '').slice(0, 10) || '.bin';
      cb(null, `ticket-${req.user?.id || 'anon'}-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TICKET_MIME.has(file.mimetype)) return cb(null, true);
    cb(new AppError(400, 'VALIDATION_ERROR', 'فرمت فایل پیوست پشتیبانی نمی‌شود'));
  },
});

function uploadAttachment(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof AppError) return next(err);
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'حجم فایل پیوست حداکثر ۵ مگابایت است' : 'خطا در آپلود فایل پیوست';
      return next(new AppError(400, 'VALIDATION_ERROR', message));
    }
    return next(err);
  });
}

router.post('/', authLimiter, optionalAuthenticate, controller.createTicketHandler);
router.get('/', authLimiter, authenticate, controller.myTicketsHandler);
router.get('/my', authLimiter, authenticate, controller.myTicketsHandler);
router.get('/unread-count', authLimiter, authenticate, controller.unreadTicketsCountHandler);
router.post('/upload', authLimiter, authenticate, uploadAttachment, (req, res, next) => {
  if (!req.file) return next(new AppError(400, 'VALIDATION_ERROR', 'فایلی انتخاب نشده است'));
  const url = `/uploads/tickets/${encodeURIComponent(req.file.filename)}`;
  return res.status(201).json({ success: true, data: { url, name: req.file.originalname || req.file.filename } });
});
router.get('/id/:id', authLimiter, authenticate, controller.getMyTicketHandler);
router.post('/:id/messages', authLimiter, authenticate, controller.addMessageHandler);
router.post('/:id/close', authLimiter, authenticate, controller.closeMyTicketHandler);
// Single-segment lookup: owners get their ticket by id, guests by tracking code.
router.get('/:tracking_code', authLimiter, optionalAuthenticate, controller.getTicketByIdOrTrackingCodeHandler);

export default router;
