import * as voidsService from '../services/voids.service.js';

export async function voidMovement(req, res) {
  const result = await voidsService.voidMovement(req.user, req.validated.params.id, req.validated.body.reason);
  res.status(200).json(result);
}

export async function restoreMovement(req, res) {
  const result = await voidsService.restoreMovement(req.user, req.validated.params.id, req.validated.body.reason);
  res.status(200).json(result);
}

export async function listTrash(req, res) {
  const result = await voidsService.listTrash(req.user.businessId, req.validated.query);
  res.status(200).json(result);
}
