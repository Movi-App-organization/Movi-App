import * as movementsService from '../services/movements.service.js';
import * as movementVoidService from '../services/movement-void.service.js';

export async function listMovements(req, res) {
  const result = await movementsService.search(req.user.businessId, req.validated.query);
  res.status(200).json(result);
}

export async function getMovement(req, res) {
  const movement = await movementsService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(movement);
}

export async function stockIn(req, res) {
  const movement = await movementsService.stockIn(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(movement);
}

export async function stockOut(req, res) {
  const movement = await movementsService.stockOut(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(movement);
}

export async function voidMovement(req, res) {
  const result = await movementVoidService.voidMovement(
    req.user,
    req.validated.params.id,
    req.validated.body.reason,
  );
  res.status(200).json(result);
}
