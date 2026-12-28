import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  if (!admin) throw new Error('admin missing');

  const cat = await prisma.marketCategory.upsert({
    where: { slug: 'demo-category' },
    update: {},
    create: { name: 'تجهیزات نمونه', slug: 'demo-category', isActive: true },
  });

  const storeA = await prisma.marketStore.upsert({
    where: { code: 'INT-STORE-A' },
    update: { status: 'APPROVED' },
    create: { code: 'INT-STORE-A', name: 'انبار داخلی ۱', slug: 'int-store-a', status: 'APPROVED', ownerUserId: admin.id },
  });
  const storeB = await prisma.marketStore.upsert({
    where: { code: 'INT-STORE-B' },
    update: { status: 'APPROVED' },
    create: { code: 'INT-STORE-B', name: 'انبار داخلی ۲', slug: 'int-store-b', status: 'APPROVED', ownerUserId: admin.id },
  });

  const product = await prisma.marketProduct.upsert({
    where: { code: 'DEMO-MULTI' },
    update: { imageUrl: '/photos/transformer.png', images: ['/photos/transformer.png'], isActive: true },
    create: {
      code: 'DEMO-MULTI',
      name: 'ترانسفورماتور نمونه',
      brand: 'هندبوک',
      description: 'کالای نمونه با چند مدل و قیمت',
      categoryId: cat.id,
      imageUrl: '/photos/transformer.png',
      images: ['/photos/transformer.png'],
      isActive: true,
    },
  });

  // variants
  const v1 = await prisma.marketProductVariant.upsert({
    where: { productId_modelCode: { productId: product.id, modelCode: 'V1' } },
    update: {},
    create: { productId: product.id, modelCode: 'V1', title: 'مدل ۱۰۰ kVA' },
  });
  const v2 = await prisma.marketProductVariant.upsert({
    where: { productId_modelCode: { productId: product.id, modelCode: 'V2' } },
    update: {},
    create: { productId: product.id, modelCode: 'V2', title: 'مدل ۲۰۰ kVA' },
  });

  // offers/listings: both stores offer both variants with different prices
  await prisma.marketListing.deleteMany({ where: { productId: product.id } });
  await prisma.marketListing.createMany({
    data: [
      { productId: product.id, variantId: v1.id, storeId: storeA.id, price: 1200000, currency: 'IRR', inventoryQuantity: 5, minOrderQuantity: 1, availability: 'IN_STOCK', priceVerified: true, lastPriceUpdate: new Date(), status: 'ACTIVE' },
      { productId: product.id, variantId: v1.id, storeId: storeB.id, price: 1350000, currency: 'IRR', inventoryQuantity: 3, minOrderQuantity: 1, availability: 'IN_STOCK', priceVerified: true, lastPriceUpdate: new Date(), status: 'ACTIVE' },
      { productId: product.id, variantId: v2.id, storeId: storeA.id, price: 2100000, currency: 'IRR', inventoryQuantity: 2, minOrderQuantity: 1, availability: 'IN_STOCK', priceVerified: true, lastPriceUpdate: new Date(), status: 'ACTIVE' },
      { productId: product.id, variantId: v2.id, storeId: storeB.id, price: 1950000, currency: 'IRR', inventoryQuantity: 4, minOrderQuantity: 1, availability: 'IN_STOCK', priceVerified: true, lastPriceUpdate: new Date(), status: 'ACTIVE' },
    ],
  });

  console.log('seeded', { product: product.id, stores: [storeA.id, storeB.id] });
}

main().then(() => prisma.$disconnect()).catch((e) => { console.error(e); process.exit(1); });
