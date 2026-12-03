import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : 'unknown';
}

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${normalizeEmail(req.body?.email)}`,
  handler: (req, res) => {
    res.status(429).json({
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Demasiados intentos, probá de nuevo más tarde' },
    });
  },
});
