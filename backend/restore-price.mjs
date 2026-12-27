import prisma from './src/config/database.js';
const store = await prisma.marketStore.findFirst({ where: { code: 'SAMPLE-STORE' } });
const product = await prisma.marketProduct.findFirst({ where: { ownerStoreId: store.id, name: 'کابل شبکه Cat6' } });
await prisma.marketListing.updateMany({ where: { productId: product.id, storeId: store.id }, data: { price: 120000 } });
console.log('restored');
await prisma.$disconnect();
