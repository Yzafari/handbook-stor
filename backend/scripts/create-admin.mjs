import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const password = 'AdminPass123!';
const hash = await bcrypt.hash(password, 12);
const user = await prisma.user.upsert({
  where: { email: 'admin@test.local' },
  update: { password: hash, role: 'SUPER_ADMIN', isActive: true },
  create: { email: 'admin@test.local', password: hash, role: 'SUPER_ADMIN', name: 'Super Admin', isActive: true },
});
console.log(JSON.stringify({ id: user.id, email: user.email, role: user.role }, null, 2));
await prisma.$disconnect();
