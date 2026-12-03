export class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST', details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, code = 'BAD_REQUEST', details) {
    return new AppError(message, 400, code, details);
  }

  static unauthorized(message = 'No autorizado', code = 'UNAUTHORIZED', details) {
    return new AppError(message, 401, code, details);
  }

  static forbidden(message = 'Acceso prohibido', code = 'FORBIDDEN', details) {
    return new AppError(message, 403, code, details);
  }

  static notFound(message = 'Recurso no encontrado', code = 'NOT_FOUND', details) {
    return new AppError(message, 404, code, details);
  }

  static conflict(message = 'Conflicto', code = 'CONFLICT', details) {
    return new AppError(message, 409, code, details);
  }
}
