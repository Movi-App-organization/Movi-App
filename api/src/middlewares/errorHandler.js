import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MYSQL_ERROR_MAP = {
  ER_DUP_ENTRY: { statusCode: 409, code: 'DUPLICATE' },
  ER_NO_REFERENCED_ROW_2: { statusCode: 422, code: 'INVALID_REFERENCE' },
  ER_CHECK_CONSTRAINT_VIOLATED: { statusCode: 422, code: 'CONSTRAINT_VIOLATION' },
  ER_ROW_IS_REFERENCED_2: { statusCode: 409, code: 'IN_USE' },
  ER_LOCK_DEADLOCK: { statusCode: 409, code: 'LOCK_CONFLICT', message: 'La operación chocó con otra en curso, reintentá' },
};

export function errorHandler(err, req, res, next) {
  const isProd = env.NODE_ENV === 'production';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
    return;
  }

  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido' } });
    return;
  }

  const mysqlMatch = MYSQL_ERROR_MAP[err.code];
  if (mysqlMatch) {
    res.status(mysqlMatch.statusCode).json({
      error: {
        code: mysqlMatch.code,
        message: mysqlMatch.message ?? 'Error de base de datos',
        ...(isProd ? {} : { details: err.message }),
      },
    });
    return;
  }

  console.error(err);

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: isProd ? 'Error interno del servidor' : err.message,
      ...(isProd ? {} : { stack: err.stack }),
    },
  });
}
