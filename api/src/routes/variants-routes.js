import { Router } from 'express';
import { getVariantByCode, searchVariants } from '../controllers/products-controller.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { codeParamSchema, variantsSearchQuerySchema } from '../validators/products-validator.js';

const router = Router();

router.get('/', auth, validate({ query: variantsSearchQuerySchema }), searchVariants);
router.get('/by-code/:code', auth, validate({ params: codeParamSchema }), getVariantByCode);

export default router;
