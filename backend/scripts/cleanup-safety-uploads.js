import { cleanupSafetyUploads, SAFETY_UPLOAD_MAX_AGE_DAYS } from '../src/services/safetyUploadCleanup.service.js';

// Removes safety videos older than 7 days from uploads/safety.
// Run it by hand with `npm run uploads:cleanup`; the API also runs it daily.
const result = await cleanupSafetyUploads();

console.info(
  `Safety upload cleanup: scanned ${result.scanned}, deleted ${result.deleted}, failed ${result.failed} ` +
    `(older than ${SAFETY_UPLOAD_MAX_AGE_DAYS} days in ${result.directory})`,
);

if (result.failed > 0) process.exitCode = 1;
