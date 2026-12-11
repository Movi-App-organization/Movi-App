import { Router } from 'express';
import { getReturn } from '../controllers/returns.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParamSchema } from '../validators/returns.validator.js';
import { RETURN_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/:id', auth, requireRole(...RETURN_ROLES), validate({ params: idParamSchema }), getReturn);

export default router;
