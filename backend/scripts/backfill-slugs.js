import prisma from '../src/config/database.js';

async function main() {
  const stores = await prisma.marketStore.findMany({
    where: { slug: null },
    select: { id: true, name: true },
  });

  for (const store of stores) {
    const slug = store.name
      .toLowerCase()
      .trim()
      .replace(/[^\\w\\s-]/g, '')
      .replace(/\\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || `store-${store.id}`;

    await prisma.marketStore.update({
      where: { id: store.id },
      data: { slug },
    });
    console.log(`Updated store ${store.id} with slug: ${slug}`);
  }

  console.log(`Backfilled ${stores.length} stores.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});