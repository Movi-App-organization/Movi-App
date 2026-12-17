import { Router } from 'express';
import {
  listCategories,
  getCategory,
  createCategory,
  updateCategory,
} from '../controllers/categories-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, categoryBodySchema } from '../validators/catalog-validator.js';

const router = Router();

router.get('/', auth, listCategories);
router.get('/:id', auth, validate({ params: idParamSchema }), getCategory);
router.post('/', auth, requireRole('admin', 'seller'), validate({ body: categoryBodySchema }), createCategory);
router.patch(
  '/:id',
  auth,
  requireRole('admin'),
  validate({ params: idParamSchema, body: categoryBodySchema }),
  updateCategory,
);

export default router;
