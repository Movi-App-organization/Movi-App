import { Router } from 'express';
import healthRoutes from './health-routes.js';
import authRoutes from './auth-routes.js';
import categoriesRoutes from './categories-routes.js';
import attributesRoutes, { attributeValuesRouter } from './attributes-routes.js';
import productsRoutes from './products-routes.js';
import variantsRoutes from './variants-routes.js';
import movementsRoutes from './movements-routes.js';
import salesRoutes from './sales-routes.js';
import paymentsRoutes from './payments-routes.js';
import returnsRoutes from './returns-routes.js';
import purchasesRoutes from './purchases-routes.js';
import dashboardRoutes from './dashboard-routes.js';
import usersRoutes from './users-routes.js';
import businessSettingsRoutes from './business-settings-routes.js';
import pushRoutes from './push-routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/categories', categoriesRoutes);
router.use('/business-settings', businessSettingsRoutes);
router.use('/attributes', attributesRoutes);
router.use('/attribute-values', attributeValuesRouter);
router.use('/products', productsRoutes);
router.use('/variants', variantsRoutes);
router.use('/movements', movementsRoutes);
router.use('/sales', salesRoutes);
router.use('/payments', paymentsRoutes);
router.use('/returns', returnsRoutes);
router.use('/purchases', purchasesRoutes);
router.use('/users', usersRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/push', pushRoutes);

export default router;
