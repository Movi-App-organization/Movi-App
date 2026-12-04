import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import categoriesRoutes from './categories.routes.js';
import attributesRoutes, { attributeValuesRouter } from './attributes.routes.js';
import productsRoutes from './products.routes.js';
import variantsRoutes from './variants.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/categories', categoriesRoutes);
router.use('/attributes', attributesRoutes);
router.use('/attribute-values', attributeValuesRouter);
router.use('/products', productsRoutes);
router.use('/variants', variantsRoutes);

export default router;
