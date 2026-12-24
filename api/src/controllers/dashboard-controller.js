import * as dashboardService from '../services/dashboard-service.js';
import { hideCosts } from '../utils/hide-costs.js';

// Resumen de Inicio del negocio del token.
export async function getDashboard(req, res) {
  res.status(200).json(hideCosts(req.user, await dashboardService.getDashboard(req.user.businessId)));
}
