import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UPLOADS_DIR } from '../../config/paths.js';
import { AppError } from '../../utils/response.util.js';
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_URL_PREFIX } from './chat.shared.js';

const CHAT_UPLOAD_DIR = path.join(UPLOADS_DIR, 'chat');
fs.mkdirSync(CHAT_UPLOAD_DIR, { recursive: true });

// Output extension for each accepted MIME type.
const FILE_TYPES = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.jpg',
  'image/webp': '.jpg',
  'image/gif': '.jpg',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

// Input extensions allowed for each acceptor MIME type (MIME + extension must match).
const ALLOWED_EXTENSIONS = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/jpg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
};

// Keep only a safe display name. The file is always stored under a UUID name.
export function sanitizeFileName(name, fallback = 'file') {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255);
  return clean || fallback;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1 },
  fileFilter(req, file, callback) {
    if (!Object.hasOwn(FILE_TYPES, file.mimetype)) {
      return callback(
        new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'فقط تصویر، PDF و فایل Word (doc/docx) مجاز است')
      );
    }
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (!ALLOWED_EXTENSIONS[file.mimetype].includes(ext)) {
      return callback(
        new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'پسوند فایل با نوع آن مطابقت ندارد')
      );
    }
    callback(null, true);
  },
});

export function uploadChatAttachment(req, res, next) {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      return next(
        new AppError(
          error.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
          'UPLOAD_ERROR',
          error.code === 'LIMIT_FILE_SIZE'
            ? 'حجم فایل نباید بیشتر از ۲ مگابایت باشد'
            : 'بارگذاری فایل ناموفق بود'
        )
      );
    }
    return next(error);
  });
}

function hasSignature(buffer, mimeType) {
  if (mimeType === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'application/msword') {
    // Legacy .doc is an OLE compound file.
    return (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
    );
  }
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    // .docx is a ZIP container.
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    );
  }
  return true;
}

/**
 * Saves one chat attachment. Images are always downsampled to at most
 * 1600px on the long side and re-encoded as JPEG quality 80. This is the
 * server-side safety net; clients compress before upload too.
 */
export async function saveChatAttachment(file) {
  if (!file?.buffer?.length) {
    throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
  }
  const mimeType = file.mimetype;
  if (mimeType.startsWith('image/')) {
    let output;
    try {
      output = await sharp(file.buffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new AppError(415, 'INVALID_IMAGE', 'فایل تصویر معتبر نیست');
    }
    const filename = `chat-${randomUUID()}.jpg`;
    await fs.promises.writeFile(path.join(CHAT_UPLOAD_DIR, filename), output.data);
    return {
      url: `${ATTACHMENT_URL_PREFIX}${filename}`,
      name: sanitizeFileName(file.originalname, filename),
      mimeType: 'image/jpeg',
      size: output.data.length,
      width: output.info.width,
      height: output.info.height,
    };
  }

  if (!hasSignature(file.buffer, mimeType)) {
    throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'محتوای فایل با نوع آن مطابقت ندارد');
  }
  const ext = FILE_TYPES[mimeType];
  const filename = `chat-${randomUUID()}${ext}`;
  await fs.promises.writeFile(path.join(CHAT_UPLOAD_DIR, filename), file.buffer);
  return {
    url: `${ATTACHMENT_URL_PREFIX}${filename}`,
    name: sanitizeFileName(file.originalname, filename),
    mimeType,
    size: file.buffer.length,
  };
}
