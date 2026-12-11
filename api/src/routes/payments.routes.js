import { Router } from 'express';
import { voidPayment } from '../controllers/payments.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, voidPaymentSchema } from '../validators/payments.validator.js';
import { PAYMENT_ROLES } from '../constants/permissions.js';

const router = Router();

router.post(
  '/:id/void',
  auth,
  requireRole(...PAYMENT_ROLES.VOID),
  validate({ params: idParamSchema, body: voidPaymentSchema }),
  voidPayment,
);

export default router;
