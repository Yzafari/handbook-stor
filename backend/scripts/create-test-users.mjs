import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const password = 'TestPass123!';
const hash = await bcrypt.hash(password, 12);

for (const [email, role] of [['admin2@test.local','ADMIN'], ['user@test.local','USER']]) {
  await prisma.user.upsert({
    where: { email },
    update: { password: hash, role, isActive: true },
    create: { email, password: hash, role, name: role, isActive: true },
  });
}
console.log('done');
await prisma.$disconnect();
