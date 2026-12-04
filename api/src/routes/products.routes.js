import { Router } from 'express';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
} from '../controllers/products.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema } from '../validators/catalog.validator.js';
import { createProductSchema, updateProductSchema, productsQuerySchema } from '../validators/products.validator.js';

const router = Router();

router.get('/', auth, validate({ query: productsQuerySchema }), listProducts);
router.get('/:id', auth, validate({ params: idParamSchema }), getProduct);
router.post(
  '/',
  auth,
  requireRole('admin', 'seller'),
  validate({ body: createProductSchema }),
  createProduct,
);
router.patch(
  '/:id',
  auth,
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateProductSchema }),
  updateProduct,
);

export default router;
