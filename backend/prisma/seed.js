import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ensureDefaultServiceCategories, ensureDefaultServices } from '../src/services/services.service.js';

const prisma = new PrismaClient();

async function seedUser({ phone, password, name, role, label }) {
  const cleanPhone = phone?.trim();
  if (!cleanPhone || !password) {
    console.info(`${label} seed skipped: phone or password not set.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({
    where: { phoneNumber: cleanPhone },
    update: {},
    create: {
      phoneNumber: cleanPhone,
      identifier: cleanPhone,
      password: passwordHash,
      name,
      role,
      status: 'Active',
      isActive: true,
    },
  });
  console.info(`${label} is ready (${cleanPhone}).`);
}

async function main() {
  // ۱. سوپر ادمین
  await seedUser({
    phone: process.env.SEED_SUPER_ADMIN_PHONE,
    password: process.env.SEED_SUPER_ADMIN_PASSWORD,
    name: 'مدیر ارشد سیستم',
    role: 'SUPER_ADMIN',
    label: 'Configured super administrator',
  });

  // ۲. ادمین اول
  await seedUser({
    phone: process.env.SEED_ADMIN_1_PHONE,
    password: process.env.SEED_ADMIN_1_PASSWORD,
    name: process.env.SEED_ADMIN_1_NAME || 'ادمین اول',
    role: 'ADMIN',
    label: 'Configured admin #1',
  });

  // ۳. ادمین دوم
  await seedUser({
    phone: process.env.SEED_ADMIN_2_PHONE,
    password: process.env.SEED_ADMIN_2_PASSWORD,
    name: process.env.SEED_ADMIN_2_NAME || 'ادمین دوم',
    role: 'ADMIN',
    label: 'Configured admin #2',
  });

  // پلن‌های پیش‌فرض
  await prisma.plan.upsert({
    where: { id: 'default-plan-1' },
    update: {},
    create: { id: 'default-plan-1', name: 'اشتراک ماهانه', description: 'دسترسی یک ماهه', price: 100000, durationDays: 30, isActive: true },
  });
  await prisma.plan.upsert({
    where: { id: 'default-plan-2' },
    update: {},
    create: { id: 'default-plan-2', name: 'اشتراک شش‌ماهه', description: 'دسترسی شش ماهه', price: 500000, durationDays: 180, isActive: true },
  });
  await prisma.plan.upsert({
    where: { id: 'default-plan-3' },
    update: {},
    create: { id: 'default-plan-3', name: 'اشتراک سالانه', description: 'دسترسی یک ساله', price: 900000, durationDays: 365, isActive: true },
  });

  await ensureDefaultServiceCategories();
  await ensureDefaultServices();
}

main()
  .catch((error) => {
    console.error('Database seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });