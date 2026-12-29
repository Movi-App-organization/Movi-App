import * as dashboardService from '../services/dashboard-service.js';
import { hideCosts } from '../utils/hide-costs.js';
import { ROLES } from '../constants/enums.js';

// Resumen de Inicio del negocio del token.
export async function getDashboard(req, res) {
  const data = await dashboardService.getDashboard(req.user.businessId, new Date(), {
    period: req.validated.query.period,
    isAdmin: req.user.role === ROLES.ADMIN,
  });
  res.status(200).json(hideCosts(req.user, data));
}
