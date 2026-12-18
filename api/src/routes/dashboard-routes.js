import { Router } from 'express';
import { getDashboard } from '../controllers/dashboard-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { DASHBOARD_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, requireRole(...DASHBOARD_ROLES), getDashboard);

export default router;
