import { AppError } from '../utils/AppError.js';

function mapIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

// `mapError(issues, req)` permite que un módulo devuelva un error propio en lugar del
// VALIDATION_ERROR genérico. Si devuelve undefined, se usa el genérico.
export function validate({ body, params, query, mapError } = {}) {
  return (req, res, next) => {
    try {
      const validated = {};

      if (body) {
        validated.body = body.parse(req.body);
        req.body = validated.body;
      }

      if (params) {
        validated.params = params.parse(req.params);
      }

      if (query) {
        validated.query = query.parse(req.query);
      }

      req.validated = validated;
      next();
    } catch (error) {
      if (error?.issues) {
        next(
          mapError?.(error.issues, req) ??
            AppError.badRequest('Datos de entrada inválidos', 'VALIDATION_ERROR', mapIssues(error.issues)),
        );
        return;
      }
      next(error);
    }
  };
}
