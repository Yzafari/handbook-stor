import prisma from '../../config/database.js';

export async function listAuctions() {
  return prisma.marketAuction.findMany({
    where: { isActive: true },
    orderBy: { endsAt: 'asc' },
  });
}

export async function listJobs() {
  return prisma.marketJob.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'desc' },
  });
}
