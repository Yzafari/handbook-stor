import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import * as controller from '../controllers/device.controller.js';

const router = Router();
router.use(authenticate);
router.get('/', controller.list);
router.post('/register', controller.register);
router.delete('/:id', controller.revoke);
export default router;
