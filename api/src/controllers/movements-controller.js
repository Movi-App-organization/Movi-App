import * as movementsService from '../services/movements-service.js';
import * as movementDetailService from '../services/movement-detail-service.js';
import * as exportService from '../services/export-service.js';
import { hideCosts } from '../utils/hide-costs.js';
import { sendCsv } from '../lib/csv.js';
import { AppError } from '../utils/AppError.js';
import { ROLES } from '../constants/enums.js';

export async function listMovements(req, res) {
  const { type, collected, purchasePaid } = req.validated.query;
  const adminOnly = type === 'purchase_unpaid' || collected || purchasePaid;
  if (adminOnly && req.user.role !== ROLES.ADMIN) throw AppError.forbidden();
  const result = await movementsService.search(req.user.businessId, req.validated.query);
  res.status(200).json(hideCosts(req.user, result));
}

export async function exportMovements(req, res) {
  sendCsv(res, await exportService.movements(req.user.businessId, req.validated.query));
}

export async function getMovement(req, res) {
  const movement = await movementDetailService.getDetail(req.user.businessId, req.validated.params.id);
  res.status(200).json(hideCosts(req.user, movement));
}

export async function stockIn(req, res) {
  const movement = await movementsService.stockIn(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(movement);
}

export async function stockOut(req, res) {
  const movement = await movementsService.stockOut(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(movement);
}
