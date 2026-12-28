import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
const hash = await bcrypt.hash('TestPass123!', 12);
await prisma.user.upsert({
  where: { email: 'admin3@test.local' },
  update: { password: hash, role: 'SUPER_ADMIN', isActive: true },
  create: { email: 'admin3@test.local', password: hash, role: 'SUPER_ADMIN', name: 'SA3', isActive: true },
});
console.log('ok');
await prisma.$disconnect();
