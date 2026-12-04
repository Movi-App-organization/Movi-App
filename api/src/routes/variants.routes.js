import { Router } from 'express';
import { getVariantByCode } from '../controllers/products.controller.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { codeParamSchema } from '../validators/products.validator.js';

const router = Router();

router.get('/by-code/:code', auth, validate({ params: codeParamSchema }), getVariantByCode);

export default router;
