import { Router } from 'express';
import { listUsers } from '../controllers/users-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { USER_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, requireRole(...USER_ROLES), listUsers);

export default router;
