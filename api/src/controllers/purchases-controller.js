import * as purchasesService from '../services/purchases-service.js';

export async function createPurchasePayment(req, res) {
  const { businessId, id: userId } = req.user;
  const purchase = await purchasesService.createPayment(businessId, userId, req.validated.params.id, req.validated.body);
  res.status(201).json(purchase);
}

export async function voidPurchasePayment(req, res) {
  const { businessId, id: userId } = req.user;
  const { id, paymentId } = req.validated.params;
  const purchase = await purchasesService.voidPayment(businessId, userId, id, paymentId, req.validated.body);
  res.status(200).json(purchase);
}
