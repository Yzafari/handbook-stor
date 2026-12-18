import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { AppError, created } from '../../utils/response.util.js';
import { UPLOADS_DIR } from '../../config/paths.js';

const router = Router();

const ATTACHMENT_DIR = path.join(UPLOADS_DIR, 'notebook');
fs.mkdirSync(ATTACHMENT_DIR, { recursive: true });

const ALLOWED = {
  'image/jpeg': { ext: '.jpg', signatures: [[0xff, 0xd8, 0xff]] },
  'image/png': { ext: '.png', signatures: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
  'image/webp': { ext: '.webp', signatures: [] },
  'application/pdf': { ext: '.pdf', signatures: [[0x25, 0x50, 0x44, 0x46, 0x2d]] },
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => callback(null, ATTACHMENT_DIR),
    filename: (req, file, callback) => {
      const ext = ALLOWED[file.mimetype]?.ext || '.bin';
      callback(null, `notebook-${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!Object.hasOwn(ALLOWED, file.mimetype)) {
      return callback(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'نوع فایل مجاز نیست'));
    }
    callback(null, true);
  },
});

async function verifyContent(filePath, mimeType) {
  if (mimeType === 'image/webp') {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const header = Buffer.alloc(12);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      return bytesRead >= 12 && header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WEBP';
    } finally {
      await handle.close();
    }
  }
  const signatures = ALLOWED[mimeType]?.signatures ?? [];
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return signatures.some((signature) =>
      bytesRead >= signature.length && signature.every((byte, index) => header[index] === byte));
  } finally {
    await handle.close();
  }
}

function uploadAttachment(req, res, next) {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      return next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', 'بارگذاری فایل ناموفق بود'));
    }
    return next(error);
  });
}

router.post('/attachments', authenticate, uploadAttachment, async (req, res, next) => {
  if (!req.file) return next(new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است'));
  try {
    const valid = await verifyContent(req.file.path, req.file.mimetype).catch(() => false);
    if (!valid) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return next(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'محتوای فایل با نوع آن مطابقت ندارد'));
    }
    return created(res, {
      url: `/uploads/notebook/${path.basename(req.file.filename)}`,
      name: req.file.originalname || req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size,
    }, 'فایل بارگذاری شد');
  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    return next(error);
  }
});

export default router;
