import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';

const REPORTABLE_TARGET_TYPES = ['PRODUCT', 'STORE', 'ORDER'];

export async function reportViolation(user, targetType, targetId, reason) {
  if (!REPORTABLE_TARGET_TYPES.includes(targetType)) {
    throw new AppError(400, 'INVALID_TARGET_TYPE', 'نوع هدف گزارش نامعتبر است');
  }

  await writeAudit(prisma, {
    actor: user,
    action: 'VIOLATION_REPORTED',
    entity: targetType,
    entityId: targetId,
    next: { targetType, targetId, reason },
    reason,
  });

  await notifyAdmins(
    'گزارش تخلف جدید',
    'کاربر ' + (user.name || user.id) + ' یک تخلف برای ' + targetType + ' با کد ' + targetId + ' گزارش کرده است. دلیل: ' + reason,
  );

  return { message: 'Violation reported successfully' };
}
