import { Router } from 'express';
import { getDashboard } from '../controllers/dashboard-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { DASHBOARD_ROLES } from '../constants/permissions.js';
import { validate } from '../middlewares/validate.js';
import { dashboardQuerySchema } from '../validators/dashboard-validator.js';

const router = Router();

router.get('/', auth, requireRole(...DASHBOARD_ROLES), validate({ query: dashboardQuerySchema }), getDashboard);

export default router;
