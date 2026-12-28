import { Router } from 'express';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  exportProducts,
  exportProductHistory,
  importTemplate,
  importProducts,
} from '../controllers/products-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema } from '../validators/catalog-validator.js';
import { ignorePaging } from '../validators/export-query.js';
import { createProductSchema, updateProductSchema, productsQuerySchema } from '../validators/products-validator.js';
import { importBodySchema, importQuerySchema } from '../validators/import-validator.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { CATALOG_CREATE_ROLES, MOVEMENT_ROLES, EXPORT_ROLES, IMPORT_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, validate({ query: productsQuerySchema }), listProducts);
// Tiene que ir antes de /:id, si no "export" se toma como un id.
router.get('/export', auth, requireRole(...EXPORT_ROLES), validate({ query: ignorePaging(productsQuerySchema) }), exportProducts);
router.get(
  '/:id/history/export',
  auth,
  requireRole(...EXPORT_ROLES),
  validate({ params: idParamSchema }),
  exportProductHistory,
);
router.get('/import/template', auth, requireRole(...IMPORT_ROLES), importTemplate);
router.post(
  '/import',
  auth,
  requireRole(...IMPORT_ROLES),
  validate({ query: importQuerySchema, body: importBodySchema }),
  importProducts,
);
router.get('/:id', auth, validate({ params: idParamSchema }), getProduct);
router.post(
  '/',
  auth,
  requireRole(...CATALOG_CREATE_ROLES),
  validate({ body: createProductSchema }),
  createProduct,
);
router.patch(
  '/:id',
  auth,
  requireRole(...MOVEMENT_ROLES[MOVEMENT_TYPES.PRODUCT_EDIT]),
  validate({ params: idParamSchema, body: updateProductSchema }),
  updateProduct,
);

export default router;
