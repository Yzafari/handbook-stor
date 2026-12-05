import { Prisma } from '@prisma/client';

export async function writeAudit(
  db,
  { actor, action, entity, entityId, previous, next, reason },
) {
  return db.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action,
      entity,
      entityId: String(entityId),
      previousValue: previous === null || previous === undefined
        ? Prisma.JsonNull
        : JSON.parse(JSON.stringify(previous)),
      newValue: next === null || next === undefined
        ? Prisma.JsonNull
        : JSON.parse(JSON.stringify(next)),
      reason: reason ? String(reason).slice(0, 500) : null,
    },
  });
}
