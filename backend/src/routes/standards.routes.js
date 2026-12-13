import { Router } from 'express';
import { getStandardHandler, listStandardsHandler } from '../controllers/standards.controller.js';

const router = Router();

// فهرست استانداردها عمومی است تا مهمان هم بتواند فایل‌ها را ببیند و دانلود کند.
router.get('/', listStandardsHandler);
// کلید فایل شامل «/» است، پس پارامتر باید wildcard باشد.
router.get('/*key', getStandardHandler);

export default router;
