import * as dashboardService from '../services/dashboard-service.js';

// Resumen de Inicio del negocio del token.
export async function getDashboard(req, res) {
  res.status(200).json(await dashboardService.getDashboard(req.user.businessId));
}
