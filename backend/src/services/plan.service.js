import prisma from '../config/database.js';

/**
 * Standard plans that every deployment must offer: one month, six months and
 * one year. The ids match the mobile and web fallback lists.
 */
export const DEFAULT_PLANS = [
  { id: 'default-plan-1', name: 'اشتراک ماهانه', description: 'دسترسی یک ماهه', price: 100000, durationDays: 30 },
  { id: 'default-plan-2', name: 'اشتراک شش‌ماهه', description: 'دسترسی شش ماهه', price: 500000, durationDays: 180 },
  { id: 'default-plan-3', name: 'اشتراک سالانه', description: 'دسترسی یک ساله', price: 900000, durationDays: 365 },
];

/**
 * Inserts any standard plan that is missing from the database. Existing rows
 * are left untouched so admin edits to price, name or active state survive.
 */
export async function ensureDefaultPlans() {
  const created = [];
  for (const plan of DEFAULT_PLANS) {
    const id = await prisma.plan.upsert({
      where: { id: plan.id },
      update: {},
      create: { ...plan, isActive: true, features: [] },
      select: { id: true },
    });
    created.push(id.id);
  }
  return created;
}

export async function listActivePlans() {
  const plans = await prisma.plan.findMany({
    where: { isActive: true },
  });
  return plans.map(toPublicPlan);
}

export async function getPlanById(id) {
  const plan = await prisma.plan.findUnique({
    where: { id },
  });
  return plan ? toPublicPlan(plan) : null;
}

export function toPublicPlan(plan) {
  if (!plan) return null;
  const { id, name, description, price, durationDays, createdAt, updatedAt } = plan;
  const features = Array.isArray(plan.features) ? plan.features : [];
  return { id, name, description, price, priceToman: price, durationDays, duration: durationDays, features, createdAt, updatedAt };
}
