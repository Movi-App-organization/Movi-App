import { Router } from 'express';
import { listMovements, getMovement, stockIn, stockOut } from '../controllers/movements.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, stockInSchema, stockOutSchema, movementsQuerySchema } from '../validators/movements.validator.js';
import { ROLES } from '../constants/enums.js';

const router = Router();

router.get('/', auth, validate({ query: movementsQuerySchema }), listMovements);
router.get('/:id', auth, validate({ params: idParamSchema }), getMovement);
router.post(
  '/stock-in',
  auth,
  requireRole(ROLES.ADMIN, ROLES.SELLER),
  validate({ body: stockInSchema }),
  stockIn,
);
router.post('/stock-out', auth, requireRole(ROLES.ADMIN), validate({ body: stockOutSchema }), stockOut);

export default router;
