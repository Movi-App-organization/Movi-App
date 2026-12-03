import { AppError } from '../utils/AppError.js';

function mapIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

export function validate({ body, params, query } = {}) {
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
        next(AppError.badRequest('Datos de entrada inválidos', 'VALIDATION_ERROR', mapIssues(error.issues)));
        return;
      }
      next(error);
    }
  };
}
