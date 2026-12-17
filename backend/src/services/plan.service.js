import prisma from '../config/database.js';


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
