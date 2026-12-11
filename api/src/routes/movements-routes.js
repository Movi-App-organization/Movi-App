import { Router } from 'express';
import { listMovements, getMovement, stockIn, stockOut } from '../controllers/movements-controller.js';
import { voidMovement, restoreMovement, listTrash } from '../controllers/voids-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, stockInSchema, stockOutSchema, movementsQuerySchema } from '../validators/movements-validator.js';
import { voidSchema, restoreSchema, trashQuerySchema } from '../validators/voids-validator.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { MOVEMENT_ROLES, VOID_ROLES, TRASH_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, validate({ query: movementsQuerySchema }), listMovements);
// Tiene que ir antes de /:id, si no "trash" se toma como un id.
router.get('/trash', auth, requireRole(...TRASH_ROLES), validate({ query: trashQuerySchema }), listTrash);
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
router.post(
  '/:id/void',
  auth,
  requireRole(...VOID_ROLES),
  validate({ params: idParamSchema, body: voidSchema }),
  voidMovement,
);
router.post(
  '/:id/restore',
  auth,
  requireRole(...VOID_ROLES),
  validate({ params: idParamSchema, body: restoreSchema }),
  restoreMovement,
);

export default router;
