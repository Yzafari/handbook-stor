import { createHash } from 'node:crypto';
import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { getSyncEntity } from '../../core/sync-entity-registry.js';
import { redis } from '../../config/redis.js';

const SYNC_DAILY_OPS_MAX = 5000;
const SYNC_PAYLOAD_MAX = 1024 * 1024; // 1MB
const SYNC_PER_REQUEST_MAX = 50;

function validateOperation(operation) {
  if (!operation || typeof operation !== 'object') throw new AppError(400, 'INVALID_SYNC_OPERATION', 'عملیات همگام‌سازی معتبر نیست');
  const syncEntity = getSyncEntity(operation.moduleName, operation.entityType);
  if (!syncEntity) throw new AppError(400, 'UNSUPPORTED_SYNC_MODULE', 'این ماژول هنوز از همگام‌سازی پشتیبانی نمی‌کند');
  if (!['CREATE', 'UPDATE', 'DELETE'].includes(operation.operation)) throw new AppError(400, 'INVALID_SYNC_OPERATION', 'نوع عملیات معتبر نیست');
  if (typeof operation.operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operation.operationId)) throw new AppError(400, 'INVALID_OPERATION_ID', 'شناسه عملیات معتبر نیست');
  if (typeof operation.entityId !== 'string' || !operation.entityId.trim() || operation.entityId.length > 128) throw new AppError(400, 'INVALID_ENTITY_ID', 'شناسه رکورد معتبر نیست');
  if (operation.operation !== 'CREATE' && (!Number.isInteger(operation.baseVersion) || operation.baseVersion < 1)) throw new AppError(400, 'BASE_VERSION_REQUIRED', 'نسخه مبنای رکورد الزامی است');
  if (operation.operation !== 'DELETE' && (!operation.payload || typeof operation.payload !== 'object' || Array.isArray(operation.payload) || !syncEntity.validatePayload(operation.payload))) throw new AppError(400, 'INVALID_SYNC_PAYLOAD', 'محتوای عملیات با قرارداد ماژول مطابقت ندارد');
}

function requestHash(operation) {
  const canonical = JSON.stringify({
    moduleName: operation.moduleName, entityType: operation.entityType, entityId: operation.entityId,
    operation: operation.operation, baseVersion: operation.baseVersion ?? null, payload: operation.payload ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

async function checkDailyQuota(userId, opsCount) {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const key = `sync:daily:ops:${userId}:${today}`;
  let used;
  try {
    used = await redis.incrBy(key, opsCount);
    if (used === opsCount) {
      await redis.expire(key, 86400); // 24 hours in seconds
    }
  } catch {
    // Redis is optional on single-machine installs; do not block sync when it is unavailable.
    return 0;
  }
  if (used > SYNC_DAILY_OPS_MAX) {
    const err = new Error('quota_exceeded');
    err.status = 429;
    err.code = 'SYNC_QUOTA_EXCEEDED';
    throw err;
  }
  return used;
}

async function checkPayloadAndCount(ops) {
  const size = Buffer.byteLength(JSON.stringify(ops));
  if (size > SYNC_PAYLOAD_MAX) {
    const err = new Error('payload_too_large');
    err.status = 413;
    err.code = 'SYNC_PAYLOAD_TOO_LARGE';
    throw err;
  }
  if (ops.length > SYNC_PER_REQUEST_MAX) {
    const err = new Error('too_many_ops');
    err.status = 400;
    err.code = 'SYNC_TOO_MANY_OPS';
    throw err;
  }
}

async function applyOne(userId, op) {
  const hash = requestHash(op);
  const key = { userId_moduleName_entityType_entityId: { userId, moduleName: op.moduleName, entityType: op.entityType, entityId: op.entityId } };

  return prisma.$transaction(async tx => {
    const current = await tx.syncRecord.findUnique({ where: key });
    const currentVersion = current?.version ?? 0;

    let conflictReason = null;
    if (op.operation === 'CREATE') {
      if (current && !current.isDeleted) conflictReason = 'RECORD_EXISTS';
    } else if (!current || current.isDeleted) {
      conflictReason = 'RECORD_NOT_FOUND';
    } else if (op.baseVersion !== current.version) {
      conflictReason = 'VERSION_MISMATCH';
    }

    if (conflictReason) {
      await tx.syncOperation.create({
        data: {
          operationId: op.operationId,
          userId,
          moduleName: op.moduleName,
          entityType: op.entityType,
          entityId: op.entityId,
          operation: op.operation,
          requestHash: hash,
          resultStatus: 'CONFLICT',
          resultVersion: currentVersion,
          conflictReason,
        },
      });
      return { status: 'CONFLICT', version: currentVersion, reason: conflictReason };
    }

    const isDelete = op.operation === 'DELETE';
    const nextVersion = currentVersion + 1;
    const nextPayload = isDelete ? (current?.payload ?? null) : op.payload;

    await tx.syncRecord.upsert({
      where: key,
      create: {
        userId,
        moduleName: op.moduleName,
        entityType: op.entityType,
        entityId: op.entityId,
        version: nextVersion,
        isDeleted: false,
        payload: nextPayload,
      },
      update: {
        version: nextVersion,
        isDeleted: isDelete,
        payload: nextPayload,
      },
    });

    await tx.syncOperation.create({
      data: {
        operationId: op.operationId,
        userId,
        moduleName: op.moduleName,
        entityType: op.entityType,
        entityId: op.entityId,
        operation: op.operation,
        requestHash: hash,
        resultStatus: 'ACCEPTED',
        resultVersion: nextVersion,
        conflictReason: null,
      },
    });

    return { status: 'ACCEPTED', version: nextVersion };
  });
}

export async function pushOperations(userId, operations) {
  await checkPayloadAndCount(operations);
  await checkDailyQuota(userId, operations.length);
  // If quota check passed, the daily counter is already incremented;
  // we just need to ensure it doesn't exceed the max on subsequent calls.
  // The actual sync logic follows:
  const seen = new Set();
  const results = [];
  for (const op of operations) {
    if (seen.has(op.operationId)) throw new AppError(400, 'DUPLICATE_OPERATION_ID', 'شناسه عملیات در یک بسته تکراری است');
    seen.add(op.operationId);
    validateOperation(op);
    try {
      const result = await applyOne(userId, op);
      results.push({ operationId: op.operationId, ...result });
    } catch (error) {
      // Concurrent retries with the same idempotency key can race on the unique index.
      if (error?.code === 'P2002' && op?.operationId) {
        const previous = await prisma.syncOperation.findUnique({ where: { operationId: op.operationId } });
        if (previous?.userId === userId) {
          if (previous.requestHash !== requestHash(op)) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'شناسه عملیات قبلاً برای درخواست دیگری استفاده شده است');
          results.push({ operationId: op.operationId, status: previous.resultStatus, version: previous.resultVersion, reason: previous.conflictReason });
          continue;
        }
      }
      throw error;
    }
  }
  return {
    acceptedOperationIds: results.filter(item => item.status === 'ACCEPTED').map(item => item.operationId),
    acceptedVersions: results.filter(item => item.status === 'ACCEPTED').map(item => ({ operationId: item.operationId, version: item.version })),
    conflicts: results.filter(item => item.status === 'CONFLICT').map(item => ({ operationId: item.operationId, reason: item.reason, currentVersion: item.version })),
  };
}

function encodeCursor(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!value || typeof value.updatedAt !== 'string' || typeof value.id !== 'string') throw new Error('invalid');
    const date = new Date(value.updatedAt);
    if (Number.isNaN(date.getTime())) throw new Error('invalid');
    return { updatedAt: date, id: value.id };
  } catch { throw new AppError(400, 'INVALID_SYNC_CURSOR', 'نشانگر همگام‌سازی معتبر نیست'); }
}

export async function pullChanges(userId, cursor, limit = 100) {
  const decoded = decodeCursor(cursor);
  const where = {
    userId,
    ...(decoded ? { OR: [
      { updatedAt: { gt: decoded.updatedAt } },
      { updatedAt: decoded.updatedAt, id: { gt: decoded.id } },
    ] } : {}),
  };
  const rows = await prisma.syncRecord.findMany({ where, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: limit + 1 });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  return {
    items: items.map(row => ({ moduleName: row.moduleName, entityType: row.entityType, entityId: row.entityId, version: row.version, deleted: row.isDeleted, payload: row.isDeleted ? null : row.payload, updatedAt: row.updatedAt })),
    nextCursor: last ? encodeCursor({ updatedAt: last.updatedAt.toISOString(), id: last.id }) : cursor ?? null,
    hasMore,
  };
}

export async function getSyncStatus(userId) {
  const [pending, conflicts, lastChange] = await Promise.all([
    prisma.syncOperation.count({ where: { userId, resultStatus: 'ACCEPTED', createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
    prisma.syncOperation.count({ where: { userId, resultStatus: 'CONFLICT', createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
    prisma.syncRecord.findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } }),
  ]);
  return { acceptedLast24Hours: pending, conflictsLast30Days: conflicts, lastChangeAt: lastChange?.updatedAt ?? null };
}

export async function getSyncRecord(userId, moduleName, entityType, entityId) {
  if (!getSyncEntity(moduleName, entityType)) throw new AppError(404, 'NOT_FOUND', 'رکورد همگام‌سازی یافت نشد');
  const record = await prisma.syncRecord.findUnique({
    where: { userId_moduleName_entityType_entityId: { userId, moduleName, entityType, entityId } },
  });
  if (!record) throw new AppError(404, 'NOT_FOUND', 'رکورد همگام‌سازی یافت نشد');
  return { moduleName: record.moduleName, entityType: record.entityType, entityId: record.entityId, version: record.version, deleted: record.isDeleted, payload: record.isDeleted ? null : record.payload, updatedAt: record.updatedAt };
}
