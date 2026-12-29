import { Router } from 'express';
import { getBusinessSettings, saveBusinessSettings } from '../controllers/business-settings-controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { businessSettingsBodySchema } from '../validators/business-settings-validator.js';
import { SETTINGS_ROLES } from '../constants/permissions.js';

const router = Router();

router.get('/', auth, requireRole(...SETTINGS_ROLES), getBusinessSettings);
router.put('/', auth, requireRole(...SETTINGS_ROLES), validate({ body: businessSettingsBodySchema }), saveBusinessSettings);

export default router;
