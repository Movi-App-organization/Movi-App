import { soldBetween } from '../repositories/dashboard-repository.js';
import { resolveDateRange } from '../services/movements-service.js';
import { sendToAdmins } from '../services/push-sender.js';
import { dailySalesMessage } from '../utils/push-messages.js';
import { runOncePerDay } from './run-once-per-day.js';

export function runDailySalesJob(now = new Date()) {
  return runOncePerDay({ kind: 'daily_sales', hour: 21, now }, async (business, day) => {
    const { fromUtc, toUtc } = resolveDateRange(day, day);
    const { sales, sold } = await soldBetween(business.id, fromUtc, toUtc);
    if (Number(sales) === 0) return 0;
    return sendToAdmins(business.id, dailySalesMessage(business.name, { sales: Number(sales), sold: Number(sold) }));
  });
}
