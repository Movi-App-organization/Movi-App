import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import * as usersRepository from '../repositories/users.repository.js';

export async function auth(req, res, next) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

  if (!token) {
    next(AppError.unauthorized('Token no provisto'));
    return;
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      next(AppError.unauthorized('Token expirado', 'TOKEN_EXPIRED'));
      return;
    }
    next(AppError.unauthorized('Token inválido', 'INVALID_TOKEN'));
    return;
  }

  try {
    const user = await usersRepository.findById(payload.sub);
    if (!user || !user.active) {
      next(AppError.unauthorized());
      return;
    }

    const membership = await usersRepository.findMembership(payload.sub, payload.businessId);
    if (!membership) {
      next(AppError.unauthorized());
      return;
    }

    req.user = { id: payload.sub, businessId: payload.businessId, role: membership.role };
    next();
  } catch (error) {
    next(error);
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
