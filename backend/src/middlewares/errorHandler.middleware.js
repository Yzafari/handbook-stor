import { AppError } from '../utils/response.util.js';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'مورد درخواستی پیدا نشد.'));
}

function sendError(res, req, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  if (req.requestId) error.requestId = req.requestId;
  const detailFields =
    details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  return res.status(status).json({
    success: false,
    // Top-level aliases remain during the web-client migration.
    code,
    message,
    ...detailFields,
    ...(details !== undefined ? { meta: details } : {}),
    error,
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    if (!res.destroyed) res.destroy(err);
    return;
  }

  if (err instanceof AppError) {
    return sendError(res, req, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(res, req, 400, 'VALIDATION_ERROR', 'اطلاعات وارد شده معتبر نیست.', err.issues);
  }

  if (err?.type === 'entity.too.large') return sendError(res, req, 413, 'PAYLOAD_TOO_LARGE', 'حجم اطلاعات ارسالی بیش از حد مجاز است.');
  if (err?.type === 'entity.parse.failed') return sendError(res, req, 400, 'INVALID_JSON', 'قالب اطلاعات ارسالی معتبر نیست.');
  if (err?.code === 'LIMIT_FILE_SIZE') return sendError(res, req, 413, 'FILE_TOO_LARGE', 'حجم فایل پیوست بیش از حد مجاز است.');

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return sendError(res, req, 409, 'CONFLICT', 'این مورد قبلاً ثبت شده است.');
    if (err.code === 'P2025') return sendError(res, req, 404, 'NOT_FOUND', 'مورد درخواستی پیدا نشد.');
  }

  if (err instanceof jwt.TokenExpiredError) return sendError(res, req, 401, 'TOKEN_EXPIRED', 'نشست شما منقضی شده است. دوباره وارد شوید.');
  if (err instanceof jwt.JsonWebTokenError) return sendError(res, req, 401, 'UNAUTHORIZED', 'احراز هویت نامعتبر است. دوباره وارد شوید.');

  // Do not expose stack traces, SQL, request bodies or provider credentials.
  console.error('Unhandled request error:', { requestId: req.requestId, message: err?.message });
  return sendError(res, req, 500, 'INTERNAL_ERROR', 'خطای داخلی سرور. لطفاً دوباره تلاش کنید.');
}
