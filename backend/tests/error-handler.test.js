import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { errorHandler, notFoundHandler } from '../src/middlewares/errorHandler.middleware.js';
import { AppError } from '../src/utils/response.util.js';

const PERSIAN = /[\u0600-\u06FF]/;

function runErrorHandler(err) {
  const req = { requestId: 'req-test' };
  let statusCode = null;
  let body = null;
  const res = {
    headersSent: false,
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  errorHandler(err, req, res, () => {});
  return { status: statusCode, body };
}

function assertPersianError(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(result.body.success, false);
  assert.equal(result.body.code, code);
  assert.equal(result.body.error.code, code);
  assert.match(result.body.message, PERSIAN, 'message must be Persian');
  assert.equal(result.body.error.message, result.body.message);
  assert.doesNotMatch(result.body.message, /Resource not found|Internal server error/i);
}

test('AppError keeps its Persian message and code', () => {
  const result = runErrorHandler(new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد'));
  assertPersianError(result, 404, 'NOT_FOUND');
  assert.equal(result.body.message, 'تیکت یافت نشد');
  assert.equal(result.body.error.requestId, 'req-test');
});

test('notFoundHandler forwards a Persian NOT_FOUND error', () => {
  let forwarded = null;
  notFoundHandler({}, {}, (err) => { forwarded = err; });
  assert.ok(forwarded instanceof AppError);
  assert.equal(forwarded.status, 404);
  assert.equal(forwarded.code, 'NOT_FOUND');
  assert.equal(forwarded.message, 'مورد درخواستی پیدا نشد.');
});

test('ZodError becomes a Persian validation error', () => {
  let zodError;
  try {
    z.object({ name: z.string() }).parse({});
  } catch (error) {
    zodError = error;
  }
  const result = runErrorHandler(zodError);
  assertPersianError(result, 400, 'VALIDATION_ERROR');
  assert.equal(result.body.message, 'اطلاعات وارد شده معتبر نیست.');
});

test('body parser and upload limit errors are Persian', () => {
  assertPersianError(
    runErrorHandler({ type: 'entity.too.large' }),
    413,
    'PAYLOAD_TOO_LARGE',
  );
  assertPersianError(
    runErrorHandler({ type: 'entity.parse.failed' }),
    400,
    'INVALID_JSON',
  );
  assertPersianError(
    runErrorHandler({ code: 'LIMIT_FILE_SIZE' }),
    413,
    'FILE_TOO_LARGE',
  );
});

test('Prisma known errors are mapped to Persian messages', () => {
  const duplicate = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });
  const duplicateResult = runErrorHandler(duplicate);
  assertPersianError(duplicateResult, 409, 'CONFLICT');
  assert.equal(duplicateResult.body.message, 'این مورد قبلاً ثبت شده است.');

  const missing = new Prisma.PrismaClientKnownRequestError('Record not found', {
    code: 'P2025',
    clientVersion: '5.22.0',
  });
  const missingResult = runErrorHandler(missing);
  assertPersianError(missingResult, 404, 'NOT_FOUND');
  assert.equal(missingResult.body.message, 'مورد درخواستی پیدا نشد.');
});

test('JWT errors are mapped to Persian messages', () => {
  const expired = runErrorHandler(new jwt.TokenExpiredError('jwt expired', new Date()));
  assertPersianError(expired, 401, 'TOKEN_EXPIRED');
  assert.equal(expired.body.message, 'نشست شما منقضی شده است. دوباره وارد شوید.');

  const invalid = runErrorHandler(new jwt.JsonWebTokenError('jwt malformed'));
  assertPersianError(invalid, 401, 'UNAUTHORIZED');
  assert.equal(invalid.body.message, 'احراز هویت نامعتبر است. دوباره وارد شوید.');
});

test('unknown errors hide English details and return a Persian 500 message', (t) => {
  t.mock.method(console, 'error', () => {});
  const result = runErrorHandler(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
  assertPersianError(result, 500, 'INTERNAL_ERROR');
  assert.equal(result.body.message, 'خطای داخلی سرور. لطفاً دوباره تلاش کنید.');
  const raw = JSON.stringify(result.body);
  assert.doesNotMatch(raw, /ECONNREFUSED|Internal server error|Resource not found/i);
});
