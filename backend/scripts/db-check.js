// Safe database connectivity check.
// Prints only OK/FAIL and a short error code. Never prints the URL, user or password.
import 'dotenv/config';
import prisma from '../src/config/database.js';

const raw = process.env.DATABASE_URL || process.env.DIRECT_URL || '';
if (!raw) {
  console.log('DB CHECK: FAIL (DATABASE_URL is not set)');
  process.exit(1);
}

try {
  new URL(raw);
} catch {
  console.log('DB CHECK: FAIL (DATABASE_URL is not a valid URL)');
  process.exit(1);
}

try {
  await prisma.$queryRaw`SELECT 1`;
  console.log('DB CHECK: OK');
  process.exit(0);
} catch (error) {
  const code = error?.code || error?.errorCode || 'UNKNOWN';
  console.log(`DB CHECK: FAIL (${code})`);
  process.exit(1);
} finally {
  await prisma.$disconnect().catch(() => {});
}
