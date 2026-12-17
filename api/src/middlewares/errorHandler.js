import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MYSQL_ERROR_MAP = {
  ER_DUP_ENTRY: { statusCode: 409, code: 'DUPLICATE' },
  ER_NO_REFERENCED_ROW_2: { statusCode: 422, code: 'INVALID_REFERENCE' },
  ER_CHECK_CONSTRAINT_VIOLATED: { statusCode: 422, code: 'CONSTRAINT_VIOLATION' },
  ER_ROW_IS_REFERENCED_2: { statusCode: 409, code: 'IN_USE' },
  ER_LOCK_DEADLOCK: { statusCode: 409, code: 'LOCK_CONFLICT', message: 'La operación chocó con otra en curso, reintentá' },
  ER_LOCK_WAIT_TIMEOUT: { statusCode: 409, code: 'LOCK_CONFLICT', message: 'La operación chocó con otra en curso, reintentá' },
};

// Qué está repetido, según el índice único que saltó (el nombre viene en el mensaje de MySQL).
const DUPLICATE_MESSAGES = {
  uk_categories_biz_name: 'Ya existe una categoría con ese nombre',
  uk_attributes_biz_name: 'Ya existe un atributo con ese nombre',
  uk_av_attr_value: 'Ya existe ese valor en el atributo',
  uk_variants_biz_code: 'Ya existe una variante con ese código',
  uk_users_email: 'Ya existe un usuario con ese email',
  uk_businesses_slug: 'Ya existe un negocio con ese identificador',
};

function duplicateMessage(err) {
  const key = Object.keys(DUPLICATE_MESSAGES).find((name) => err.message?.includes(name));
  return key ? DUPLICATE_MESSAGES[key] : 'Ya existe un registro con los mismos datos';
}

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

  if (err.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'El cuerpo de la solicitud es demasiado grande (máximo 1 MB)' },
    });
    return;
  }

  const mysqlMatch = MYSQL_ERROR_MAP[err.code];
  if (mysqlMatch) {
    res.status(mysqlMatch.statusCode).json({
      error: {
        code: mysqlMatch.code,
        message: err.code === 'ER_DUP_ENTRY' ? duplicateMessage(err) : (mysqlMatch.message ?? 'Error de base de datos'),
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
