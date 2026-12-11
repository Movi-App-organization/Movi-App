import * as paymentsService from '../services/payments.service.js';

export async function createPayment(req, res) {
  const sale = await paymentsService.create(
    req.user.businessId,
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(201).json(sale);
}

export async function voidPayment(req, res) {
  const sale = await paymentsService.voidPayment(
    req.user.businessId,
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(200).json(sale);
}
