// Se importa antes que helpers.js: env.js lee las variables al cargarse.
import { randomUUID } from 'node:crypto';
import { mock } from 'node:test';
import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = keys.publicKey;
process.env.VAPID_PRIVATE_KEY = keys.privateKey;
process.env.VAPID_SUBJECT = 'mailto:test@test.local';

export const sent = [];

// `failWith(subscription)` devuelve el status con el que falla ese envío, o null si sale bien.
export function mockPush(failWith = () => null) {
  mock.restoreAll();
  sent.length = 0;
  mock.method(webpush, 'sendNotification', async (subscription, payload) => {
    const statusCode = failWith(subscription);
    if (statusCode) throw Object.assign(new Error('falla simulada'), { statusCode });
    sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) });
    return { statusCode: 201 };
  });
}

export const subscription = (name = 'sub') => ({
  endpoint: `https://push.example.test/${name}-${randomUUID()}`,
  keys: { p256dh: 'clave_p256dh', auth: 'clave_auth' },
});
