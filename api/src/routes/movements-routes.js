import { Router } from 'express';
import { listMovements, exportMovements, getMovement, stockIn, stockOut } from '../controllers/movements-controller.js';
import { voidMovement, restoreMovement, listTrash } from '../controllers/voids-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema, stockInSchema, stockOutSchema, movementsQuerySchema } from '../validators/movements-validator.js';
import { ignorePaging } from '../validators/export-query.js';
import { voidSchema, restoreSchema, trashQuerySchema } from '../validators/voids-validator.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { MOVEMENT_ROLES, VOID_ROLES, TRASH_ROLES, EXPORT_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, validate({ query: movementsQuerySchema }), listMovements);
// Las rutas con nombre van antes de /:id, si no "export" y "trash" se toman como un id.
router.get('/export', auth, requireRole(...EXPORT_ROLES), validate({ query: ignorePaging(movementsQuerySchema) }), exportMovements);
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
