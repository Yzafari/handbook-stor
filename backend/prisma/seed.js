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
    // Keep the configured admin credentials and role in sync so a seeded
    // account can always sign in after the seed runs.
    update: {
      password: passwordHash,
      role,
      isActive: true,
      identifier: cleanPhone,
      failedLoginCount: 0,
      lockedUntil: null,
    },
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

  // Sample market data for fresh databases (idempotent).
  await seedMarketCategories(prisma);
  await seedMarketSample(prisma);
}

main()
  .catch((error) => {
    console.error('Database seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
async function seedMarketCategories(prisma) {
  const categories = [
    'تجهیزات فشار ضعیف',
    'تجهیزات فشار متوسط',
    'تجهیزات فشار قوی',
    'پایههای برق و متعلقات',
    'هادیها و کابلها',
    'ترانسفورماتورها',
    'تجهیزات حفاظتی',
    'مقرهها',
    'یراقآلات و اتصالات',
    'تابلوهای برق',
    'تجهیزات ارتینگ',
    'روشنایی',
    'ابزار و تجهیزات ایمنی',
    'تجهیزات اندازهگیری',
    'سایر تجهیزات',
  ];

  for (const [index, name] of categories.entries()) {
    const slug = `market-cat-${index + 1}`;
    await prisma.marketCategory.upsert({
      where: { slug },
      update: { name, sortOrder: index + 1, isActive: true },
      create: { name, slug, sortOrder: index + 1, isActive: true },
    });
  }
  console.info('Market categories seeded.');
}

async function seedMarketSample(prisma) {
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } })
    || await prisma.user.create({ data: { email: 'sample-owner@example.com', password: 'x', name: 'Sample Owner', role: 'SUPER_ADMIN', isActive: true } });

  const category = await prisma.marketCategory.upsert({
    where: { slug: 'sample-category' },
    update: { name: 'تجهیزات شبکه برق', isActive: true },
    create: { name: 'تجهیزات شبکه برق', slug: 'sample-category', isActive: true },
  });

  const store = await prisma.marketStore.upsert({
    where: { code: 'SAMPLE-STORE' },
    update: { name: 'فروشگاه نمونه', status: 'APPROVED' },
    create: { code: 'SAMPLE-STORE', name: 'فروشگاه نمونه', slug: 'sample-store', status: 'APPROVED', ownerUserId: owner.id },
  });

  const samples = [
    { code: 'SMP-001', name: 'ترانسفورماتور توزیع 200KVA', brand: 'ایران ترانسفو', description: 'ترانسفورماتور روغنی توزیع فشار ضعیف', price: 185000000, stock: 4, image: 'photos/transformer.png' },
    { code: 'SMP-002', name: 'کابل خودنگهدار 3×70+54.6', brand: 'کابل البرز', description: 'کابل خودنگهدار فشار ضعیف', price: 420000, stock: 120, image: 'photos/cable.png' },
    { code: 'SMP-003', name: 'فیوز مینیاتوری 32A', brand: 'Schneider', description: 'کلید مینیاتوری تک‌فاز', price: 185000, stock: 60, image: 'photos/mcb.png' },
    { code: 'SMP-004', name: 'رله کنترل فاز', brand: 'Selec', description: 'رله کنترل فاز دیجیتال', price: 1250000, stock: 15, image: 'photos/phase_relay.png' },
    { code: 'SMP-005', name: 'کنتور سه‌فاز دیجیتال', brand: 'فراتب', description: 'کنتور هوشمند سه‌فاز', price: 6800000, stock: 8, image: 'photos/meter.png' },
    { code: 'SMP-006', name: 'پایه بتنی 9 متری', brand: 'پایه‌سازان', description: 'پایه بتنی گرد 9 متری', price: 3200000, stock: 20, image: 'photos/pole.png' },
  ];

  for (const s of samples) {
    const product = await prisma.marketProduct.upsert({
      where: { code: s.code },
      update: { name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
      create: { code: s.code, name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
    });
    const existingListing = await prisma.marketListing.findFirst({ where: { productId: product.id, storeId: store.id, variantId: null } });
    if (existingListing) {
      await prisma.marketListing.update({ where: { id: existingListing.id }, data: { price: s.price, inventoryQuantity: s.stock, status: 'ACTIVE', priceVerified: true, availability: 'IN_STOCK' } });
    } else {
      await prisma.marketListing.create({ data: { productId: product.id, storeId: store.id, price: s.price, currency: 'IRR', status: 'ACTIVE', inventoryQuantity: s.stock, priceVerified: true, availability: 'IN_STOCK' } });
    }
  }
  console.info('Sample market data seeded.');
}
