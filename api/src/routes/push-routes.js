import { Router } from 'express';
import { getPublicKey, subscribe, unsubscribe } from '../controllers/push-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { subscribeBodySchema, unsubscribeBodySchema } from '../validators/push-validator.js';
import { PUSH_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/public-key', auth, requireRole(...PUSH_ROLES), getPublicKey);
router.post('/subscribe', auth, requireRole(...PUSH_ROLES), validate({ body: subscribeBodySchema }), subscribe);
router.delete('/subscribe', auth, requireRole(...PUSH_ROLES), validate({ body: unsubscribeBodySchema }), unsubscribe);

export default router;
