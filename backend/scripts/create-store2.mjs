import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const admin = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
const store = await prisma.marketStore.upsert({
  where: { code: 'INT-STORE-2' },
  update: { status: 'APPROVED' },
  create: { code: 'INT-STORE-2', name: 'انبار داخلی ۲', slug: 'int-store-2', status: 'APPROVED', ownerUserId: admin.id },
});
console.log(store.id);
await prisma.$disconnect();
