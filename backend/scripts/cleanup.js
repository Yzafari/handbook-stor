import prisma from '../src/config/database.js';

// Daily cleanup cron job
// Runs at 02:00 UTC every day

// 1. Delete expired refresh tokens (expired or revoked > 30 days ago)
await prisma.refreshToken.deleteMany({
  where: {
    OR: [
      { expiresAt: { lt: new Date() } },
      { revokedAt: { lt: new Date(Date.now() - 30 * 86400_000) } },
    ],
  },
});

// 2. Delete old sync operations (> 90 days old)
await prisma.syncOperation.deleteMany({
  where: {
    createdAt: {
      lt: new Date(Date.now() - 90 * 86400_000),
    },
  },
});

// 3. Delete orphaned cached documents (no local URI, old cached_at)
await prisma.cachedDocument.deleteMany({
  where: {
    localUri: null,
    cachedAt: {
      lt: new Date(Date.now() - 30 * 86400_000),
    },
  },
});

// 4. Delete old calculation history (> 1 year old)
await prisma.calcHistory.deleteMany({
  where: {
    createdAt: {
      lt: new Date(Date.now() - 365 * 86400_000),
    },
  },
});

console.log('Daily cleanup completed');