import { z } from 'zod';

const settingValue = z.number().int().min(0).max(999);

export const businessSettingsBodySchema = z.strictObject({
  lowStockThreshold: settingValue,
  suggestedMarkup: settingValue,
});
