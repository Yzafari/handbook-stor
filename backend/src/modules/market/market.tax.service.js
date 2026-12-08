import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

const MAX_RATE_BP = 10000;
const PRISMA_RECORD_NOT_FOUND = 'P2025';

function validationError(message) {
  return new AppError(400, 'VALIDATION_ERROR', message);
}

function taxRuleNotFound() {
  return new AppError(404, 'TAX_RULE_NOT_FOUND', 'قانون مالیاتی یافت نشد');
}

function isRecordNotFound(error) {
  return error?.code === PRISMA_RECORD_NOT_FOUND;
}

function validateTaxRule(data, { partial }) {
  const input = data && typeof data === 'object' ? data : {};
  const has = (key) => input[key] !== undefined;
  const values = {};

  if (has('name') || !partial) {
    if (typeof input.name !== 'string' || !input.name.trim()) {
      throw validationError('نام قانون مالیاتی الزامی است');
    }
    values.name = input.name.trim();
  }

  if (has('rateBp') || !partial) {
    if (!Number.isInteger(input.rateBp) || input.rateBp < 0 || input.rateBp > MAX_RATE_BP) {
      throw validationError(`rateBp باید عددی صحیح بین 0 و ${MAX_RATE_BP} باشد`);
    }
    values.rateBp = input.rateBp;
  }

  if (has('validFrom') || !partial) {
    const validFrom = input.validFrom == null ? null : new Date(input.validFrom);
    if (!validFrom || Number.isNaN(validFrom.getTime())) {
      throw validationError('تاریخ شروع اعتبار نامعتبر است');
    }
    values.validFrom = validFrom;
  }

  if (has('isActive')) {
    if (typeof input.isActive !== 'boolean') {
      throw validationError('isActive باید مقدار boolean باشد');
    }
    values.isActive = input.isActive;
  } else if (!partial) {
    values.isActive = true;
  }

  return values;
}

export async function listTaxRules() {
  return prisma.marketTaxRule.findMany({
    orderBy: { createdAt: 'desc' },
  });
}

export async function createTaxRule(data) {
  const values = validateTaxRule(data, { partial: false });
  return prisma.marketTaxRule.create({ data: values });
}

export async function updateTaxRule(id, data) {
  const values = validateTaxRule(data, { partial: true });
  if (Object.keys(values).length === 0) {
    throw validationError('فیلد معتبری برای به‌روزرسانی ارسال نشده است');
  }

  try {
    return await prisma.marketTaxRule.update({ where: { id }, data: values });
  } catch (error) {
    if (isRecordNotFound(error)) throw taxRuleNotFound();
    throw error;
  }
}

export async function deleteTaxRule(id) {
  try {
    return await prisma.marketTaxRule.delete({ where: { id } });
  } catch (error) {
    if (isRecordNotFound(error)) throw taxRuleNotFound();
    throw error;
  }
}
