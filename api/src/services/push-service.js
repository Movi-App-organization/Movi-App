import { createHash } from 'node:crypto';
import * as pushRepository from '../repositories/push-repository.js';
import { publicKey } from './push-sender.js';

const hashOf = (endpoint) => createHash('sha256').update(endpoint).digest('hex');

export function getPublicKey() {
  return publicKey;
}

export async function subscribe({ id: userId, businessId }, { endpoint, keys }) {
  await pushRepository.upsert({ businessId, userId, endpoint, endpointHash: hashOf(endpoint), ...keys });
}

export async function unsubscribe({ id: userId, businessId }, { endpoint }) {
  await pushRepository.removeOwn(businessId, userId, hashOf(endpoint));
}
