import { Router } from 'express';
import { listSales, getSale, createSale, deliverSale } from '../controllers/sales.controller.js';
import { createPayment } from '../controllers/payments.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, createSaleSchema, salesQuerySchema, mapSaleError } from '../validators/sales.validator.js';
import { createPaymentSchema } from '../validators/payments.validator.js';
import { SALE_ROLES, PAYMENT_ROLES } from '../constants/permissions.js';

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
router.post('/:id/deliver', auth, requireRole(...SALE_ROLES), validate({ params: idParamSchema }), deliverSale);
router.post(
  '/:id/payments',
  auth,
  requireRole(...PAYMENT_ROLES.CREATE),
  validate({ params: idParamSchema, body: createPaymentSchema }),
  createPayment,
);

export default router;
