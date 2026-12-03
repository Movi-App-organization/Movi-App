import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function auth(req, res, next) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

  if (!token) {
    next(AppError.unauthorized('Token no provisto'));
    return;
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    req.user = {
      id: payload.id,
      businessId: payload.businessId,
      role: payload.role,
    };
    next();
  } catch {
    next(AppError.unauthorized('Token inválido o expirado'));
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(AppError.forbidden('No tenés permisos para esta acción'));
      return;
    }
    next();
  };
}
