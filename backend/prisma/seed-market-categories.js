import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const categories = [
    'تجهیزات فشار ضعیف',
    'تجهیزات فشار متوسط',
    'تجهیزات فشار قوی',
    'پایههای برق و متعلقات',
    'هادیها و کابلها',
    'ترانسفورماتورها',
    'تجهیزات حفاظتی',
    'مقرهها',
    'یراقآلات و اتصالات',
    'تابلوهای برق',
    'تجهیزات ارتینگ',
    'روشنایی',
    'ابزار و تجهیزات ایمنی',
    'تجهیزات اندازهگیری',
    'سایر تجهیزات',
  ];

  let created = 0;
  let alreadyExisted = 0;

  for (const [index, name] of categories.entries()) {
    const slug = `market-cat-${index + 1}`;
    const existing = await prisma.marketCategory.findFirst({
      where: { slug },
    });

    if (existing) {
      alreadyExisted += 1;
      continue;
    }

    await prisma.marketCategory.create({
      data: { name, slug, sortOrder: index + 1, isActive: true },
    });
    created += 1;
  }

  console.info(`Market categories seeded: ${created} created, ${alreadyExisted} already existed.`);
}

main().catch((error) => { console.error('Market category seed failed:', error.message); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
