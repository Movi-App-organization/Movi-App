import { Router } from 'express';
import {
  listMovements,
  getMovement,
  stockIn,
  stockOut,
  voidMovement,
} from '../controllers/movements.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  idParamSchema,
  stockInSchema,
  stockOutSchema,
  voidSchema,
  movementsQuerySchema,
} from '../validators/movements.validator.js';
import { ROLES, MOVEMENT_TYPES } from '../constants/enums.js';
import { MOVEMENT_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, validate({ query: movementsQuerySchema }), listMovements);
router.get('/:id', auth, validate({ params: idParamSchema }), getMovement);
router.post(
  '/stock-in',
  auth,
  requireRole(...MOVEMENT_ROLES[MOVEMENT_TYPES.STOCK_IN]),
  validate({ body: stockInSchema }),
  stockIn,
);
router.post(
  '/stock-out',
  auth,
  requireRole(...MOVEMENT_ROLES[MOVEMENT_TYPES.STOCK_OUT]),
  validate({ body: stockOutSchema }),
  stockOut,
);
// El permiso según el tipo de movimiento se valida en el service.
router.post(
  '/:id/void',
  auth,
  requireRole(ROLES.ADMIN, ROLES.SELLER),
  validate({ params: idParamSchema, body: voidSchema }),
  voidMovement,
);

export default router;
