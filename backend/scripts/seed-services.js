import 'dotenv/config';
import { ensureDefaultServiceCategories, ensureDefaultServices } from '../src/services/services.service.js';

async function main() {
  await ensureDefaultServiceCategories();
  const created = await ensureDefaultServices();
  console.log('Seeded service items. Created:', created, 'Total:', (await import('../src/services/services.service.js')).DEFAULT_SERVICE_ITEMS.length);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });