import { sumPurchaseDebt } from '../repositories/dashboard-repository.js';
import { sumCustomerDebt } from '../repositories/push-summary-repository.js';
import { sendToAdmins } from '../services/push-sender.js';
import { dailyDebtsMessage } from '../utils/push-messages.js';
import { runOncePerDay } from './run-once-per-day.js';

const toNumbers = ({ total, count }) => ({ total: Number(total), count: Number(count) });

export function runDailyDebtsJob(now = new Date()) {
  return runOncePerDay({ kind: 'daily_debts', hour: 9, now }, async (business) => {
    const customers = toNumbers(await sumCustomerDebt(business.id));
    const suppliers = toNumbers(await sumPurchaseDebt(business.id));
    if (customers.total === 0 && suppliers.total === 0) return 0;
    return sendToAdmins(business.id, dailyDebtsMessage(business.name, customers, suppliers));
  });
}
