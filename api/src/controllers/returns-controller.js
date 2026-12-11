import * as returnsService from '../services/returns-service.js';

export async function createReturn(req, res) {
  const result = await returnsService.createReturn(
    req.user.businessId,
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(201).json(result);
}

export async function getReturn(req, res) {
  const result = await returnsService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(result);
}
