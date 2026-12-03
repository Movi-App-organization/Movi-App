import pkg from '../../package.json' with { type: 'json' };
import { env } from '../config/env.js';
import { ping } from '../config/db.js';

export async function getHealth(req, res) {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    env: env.NODE_ENV,
    version: pkg.version,
  });
}

export async function getHealthDb(req, res) {
  try {
    await ping();
    res.status(200).json({ db: 'ok' });
  } catch (error) {
    res.status(503).json({ db: 'error', code: error.code ?? 'DB_UNAVAILABLE' });
  }
}
