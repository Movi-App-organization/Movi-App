import webpush from 'web-push';
import { env } from '../config/env.js';
import * as pushRepository from '../repositories/push-repository.js';

const SEND_OPTIONS = Object.freeze({ TTL: 12 * 60 * 60, timeout: 10_000 });
const GONE = new Set([404, 410]);

// Se evalúa una sola vez, al cargar el módulo: el aviso sale una sola vez en el log.
function configure() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    console.log('Push apagado: faltan VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT');
    return false;
  }
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    return true;
  } catch (error) {
    console.log(`Push apagado: configuración VAPID inválida (${error.message})`);
    return false;
  }
}

export const pushEnabled = configure();
export const publicKey = pushEnabled ? env.VAPID_PUBLIC_KEY : null;

async function sendOne(businessId, { id, endpoint, p256dh, auth }, payload) {
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, payload, SEND_OPTIONS);
    return true;
  } catch (error) {
    // Nunca se loguea el endpoint: quien lo tiene puede identificar el dispositivo.
    console.error(`Push no enviado (suscripción ${id}): ${error.statusCode ?? error.message}`);
    if (GONE.has(error.statusCode)) {
      await pushRepository
        .removeById(businessId, id)
        .catch((dbError) => console.error(`No se pudo borrar la suscripción ${id}: ${dbError.message}`));
    }
    return false;
  }
}

// `message` = { title, body }. Devuelve cuántos envíos salieron bien. Un error de envío no lanza;
// un error al leer las suscripciones sí, para que el job pueda reintentar.
export async function sendToAdmins(businessId, message) {
  if (!pushEnabled) return 0;
  const subscriptions = await pushRepository.findAdminSubscriptions(businessId);
  const payload = JSON.stringify(message);
  const results = await Promise.all(subscriptions.map((sub) => sendOne(businessId, sub, payload)));
  return results.filter(Boolean).length;
}
