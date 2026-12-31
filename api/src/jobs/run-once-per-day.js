import { BUSINESS_UTC_OFFSET } from '../constants/enums.js';
import { businessDay } from '../services/dashboard-service.js';
import * as pushLog from '../repositories/push-log-repository.js';

const OFFSET_MS = Number(BUSINESS_UTC_OFFSET.slice(0, 3)) * 60 * 60 * 1000;
const businessHour = (now) => new Date(now.getTime() + OFFSET_MS).getUTCHours();

// Corre `work(business, day)` una vez por negocio y día, desde las `hour`:00. El día se marca ANTES
// de enviar: si el server cae a mitad, ese día se pierde pero no se duplica.
export async function runOncePerDay({ kind, hour, now }, work) {
  if (businessHour(now) < hour) return;
  const day = businessDay(now);

  for (const business of await pushLog.findPendingBusinesses(kind, day)) {
    try {
      if (!(await pushLog.claim(business.id, kind, day))) continue;
      let sentCount;
      try {
        sentCount = await work(business, day);
      } catch (error) {
        // `work` solo lanza antes de enviar (un envío fallido no lanza): se puede reintentar.
        await pushLog.release(business.id, kind, day);
        throw error;
      }
      await pushLog.setSentCount(business.id, kind, day, sentCount);
    } catch (error) {
      console.error(`Job ${kind}, negocio ${business.id}: ${error.message}`);
    }
  }
}
