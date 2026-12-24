import { Router } from 'express';
import { createPurchasePayment, voidPurchasePayment } from '../controllers/purchases-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  idParamSchema,
  createPurchasePaymentSchema,
  purchasePaymentParamsSchema,
  voidPaymentSchema,
} from '../validators/purchases-validator.js';
import { PURCHASE_ROLES } from '../constants/permissions.js';

const router = Router();

router.post(
  '/:id/payments',
  auth,
  requireRole(...PURCHASE_ROLES),
  validate({ params: idParamSchema, body: createPurchasePaymentSchema }),
  createPurchasePayment,
);
router.post(
  '/:id/payments/:paymentId/void',
  auth,
  requireRole(...PURCHASE_ROLES),
  validate({ params: purchasePaymentParamsSchema, body: voidPaymentSchema }),
  voidPurchasePayment,
);

export default router;
