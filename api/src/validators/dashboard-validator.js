import { z } from 'zod';
import { PERIOD_DAYS } from '../services/dashboard-service.js';

export const dashboardQuerySchema = z.object({
  period: z.enum(Object.keys(PERIOD_DAYS)).default('today'),
});
