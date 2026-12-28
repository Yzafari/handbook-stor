import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

function normalize(settings) {
  return {
    id: 1,
    companyName: settings?.companyName || 'نرم‌افزار هندبوک توزیع',
    address: settings?.address || null,
    phone: settings?.phone || null,
    email: settings?.email || null,
    website: settings?.website || null,
    nationalId: settings?.nationalId || null,
    economicCode: settings?.economicCode || null,
    supportPhone: settings?.supportPhone || null,
    vatRate: Number.isInteger(settings?.vatRate) ? settings.vatRate : 0,
    defaultTerms: settings?.defaultTerms || null,
    updatedAt: settings?.updatedAt || null,
  };
}

export async function getCompanySettings() {
  const row = await prisma.marketCompanySettings.findUnique({ where: { id: 1 } });
  if (row) return normalize(row);
  const created = await prisma.marketCompanySettings.create({ data: { id: 1, companyName: 'نرم‌افزار هندبوک توزیع', supportPhone: '08346524465', vatRate: 0 } });
  return normalize(created);
}

export async function updateCompanySettings(payload = {}) {
  const companyName = String(payload.companyName || '').trim();
  if (!companyName) throw new AppError(400, 'VALIDATION_ERROR', 'نام شرکت الزامی است.');
  const vatRate = Number(payload.vatRate ?? 0);
  if (!Number.isInteger(vatRate) || vatRate < 0 || vatRate > 25) throw new AppError(400, 'VALIDATION_ERROR', 'نرخ مالیات باید بین ۰ تا ۲۵ باشد.');

  const data = {
    companyName,
    address: payload.address ? String(payload.address).trim() || null : null,
    phone: payload.phone ? String(payload.phone).trim() || null : null,
    email: payload.email ? String(payload.email).trim() || null : null,
    website: payload.website ? String(payload.website).trim() || null : null,
    nationalId: payload.nationalId ? String(payload.nationalId).trim() || null : null,
    economicCode: payload.economicCode ? String(payload.economicCode).trim() || null : null,
    supportPhone: payload.supportPhone ? String(payload.supportPhone).trim() || null : null,
    vatRate,
    defaultTerms: payload.defaultTerms ? String(payload.defaultTerms).trim() || null : null,
  };

  const row = await prisma.marketCompanySettings.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
  });
  return normalize(row);
}

export async function getPublicCompanySettings() {
  const s = await getCompanySettings();
  return { companyName: s.companyName, supportPhone: s.supportPhone };
}