import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import prisma from '../src/config/database.js';
import { commissionRateBpFromPercent } from '../src/modules/market/market.money.js';

/**
 * Pure mapping: seller orders that never captured a commission snapshot get one
 * derived from their store's current rate. Rows that already have a value are
 * left untouched so the script is idempotent.
 */
export function planCommissionBackfill(sellerOrders = []) {
  return sellerOrders
    .filter((order) => order && order.commissionRateBp === null && order.store)
    .map((order) => ({
      id: order.id,
      commissionRateBp: commissionRateBpFromPercent(order.store.commissionRate),
    }));
}

async function main() {
  const apply = process.argv.includes('--apply');
  let cursor = null;
  let scanned = 0;
  let updated = 0;

  for (;;) {
    const rows = await prisma.marketSellerOrder.findMany({
      where: { commissionRateBp: null, ...(cursor ? { id: { gt: cursor } } : {}) },
      select: {
        id: true,
        commissionRateBp: true,
        store: { select: { commissionRate: true } },
      },
      orderBy: { id: 'asc' },
      take: 200,
    });
    if (!rows.length) break;

    cursor = rows[rows.length - 1].id;
    scanned += rows.length;

    const updates = planCommissionBackfill(rows);
    if (apply) {
      for (const update of updates) {
        await prisma.marketSellerOrder.update({
          where: { id: update.id },
          data: { commissionRateBp: update.commissionRateBp },
        });
        updated += 1;
      }
    }
  }

  if (apply) {
    console.log(`Applied commission snapshots to ${updated} of ${scanned} seller order(s).`);
  } else {
    console.log(`Dry run: ${scanned} seller order(s) without a commission snapshot.`);
    console.log('Re-run with --apply to write the values.');
  }
}

const isDirectRun = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isDirectRun) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}