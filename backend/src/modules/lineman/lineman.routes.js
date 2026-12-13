import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import * as controller from './lineman.controller.js';

const router = Router();

// The profile belongs to the signed-in account. Every failure (storage, auth,
// validation) goes through the shared error middleware, so a broken game save
// answers 4xx/5xx on these two routes only and leaves the rest of the API alone.
router.use(authenticate);
router.get('/profile', controller.getProfile);
router.put('/profile', controller.saveProfile);
export default router;
