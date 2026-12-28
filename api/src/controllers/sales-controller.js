import * as salesService from '../services/sales-service.js';

export async function listSales(req, res) {
  const result = await salesService.search(req.user.businessId, req.validated.query);
  res.status(200).json(result);
}

export async function getSale(req, res) {
  const sale = await salesService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(sale);
}

export async function createSale(req, res) {
  const sale = await salesService.create(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(sale);
}

export async function deliverSale(req, res) {
  const sale = await salesService.deliver(
    req.user.businessId,
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(200).json(sale);
}
