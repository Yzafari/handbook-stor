import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validation.middleware.js';
import { registerDeviceSchema, deviceIdParamSchema } from '../validators/device.validator.js';
import { notificationReceiptsSchema } from '../validators/user.validator.js';
import * as controller from '../controllers/device.controller.js';
import * as userController from '../controllers/user.controller.js';

const router = Router();
router.use(authenticate);
router.get('/', controller.list);
router.post('/register', validate({ body: registerDeviceSchema }), controller.register);
router.delete('/:id', validate({ params: deviceIdParamSchema }), controller.revoke);
router.post('/:id/notification-receipts', validate({ params: deviceIdParamSchema, body: notificationReceiptsSchema }), userController.recordNotificationReceipts);
router.post('/push-token', controller.pushToken);
export default router;
