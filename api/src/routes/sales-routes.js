import { Router } from 'express';
import { listSales, getSale, createSale, deliverSale } from '../controllers/sales-controller.js';
import { createReturn } from '../controllers/returns-controller.js';
import { createPayment } from '../controllers/payments-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, createSaleSchema, deliverSaleSchema, salesQuerySchema, mapSaleError } from '../validators/sales-validator.js';
import { createPaymentSchema } from '../validators/payments-validator.js';
import { createReturnSchema } from '../validators/returns-validator.js';
import { SALE_ROLES, PAYMENT_ROLES, RETURN_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, requireRole(...SALE_ROLES), validate({ query: salesQuerySchema }), listSales);
router.get('/:id', auth, requireRole(...SALE_ROLES), validate({ params: idParamSchema }), getSale);
router.post(
  '/',
  auth,
  requireRole(...SALE_ROLES),
  validate({ body: createSaleSchema, mapError: mapSaleError }),
  createSale,
);
router.post(
  '/:id/deliver',
  auth,
  requireRole(...SALE_ROLES),
  validate({ params: idParamSchema, body: deliverSaleSchema }),
  deliverSale,
);
router.post(
  '/:id/payments',
  auth,
  requireRole(...PAYMENT_ROLES.CREATE),
  validate({ params: idParamSchema, body: createPaymentSchema }),
  createPayment,
);
router.post(
  '/:id/returns',
  auth,
  requireRole(...RETURN_ROLES),
  validate({ params: idParamSchema, body: createReturnSchema }),
  createReturn,
);

export default router;
