import * as pushService from '../services/push-service.js';

export function getPublicKey(req, res) {
  res.status(200).json({ publicKey: pushService.getPublicKey() });
}

export async function subscribe(req, res) {
  await pushService.subscribe(req.user, req.validated.body);
  res.status(204).end();
}

export async function unsubscribe(req, res) {
  await pushService.unsubscribe(req.user, req.validated.body);
  res.status(204).end();
}
