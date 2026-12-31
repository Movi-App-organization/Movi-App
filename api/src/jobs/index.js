import cron from 'node-cron';
import { pushEnabled } from '../services/push-sender.js';
import { runDailySalesJob } from './daily-sales-job.js';
import { runDailyDebtsJob } from './daily-debts-job.js';

async function runDueJobs() {
  for (const job of [runDailySalesJob, runDailyDebtsJob]) {
    await job().catch((error) => console.error(`Falló un job de push: ${error.message}`));
  }
}

// Corre lo pendiente al arrancar y después cada 5 minutos. Devuelve la función que detiene los jobs.
export function startJobs() {
  if (!pushEnabled) return () => {};
  const task = cron.schedule('*/5 * * * *', () => runDueJobs(), {
    timezone: 'America/Argentina/Mendoza',
    noOverlap: true,
  });
  runDueJobs();
  return () => task.stop();
}
