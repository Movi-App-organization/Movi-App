import * as productsService from '../services/products-service.js';
import { hideCosts } from '../utils/hide-costs.js';

export async function listProducts(req, res) {
  const result = await productsService.list(req.user.businessId, req.validated.query);
  res.status(200).json(result);
}

export async function getProduct(req, res) {
  const product = await productsService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(hideCosts(req.user, product));
}

export async function createProduct(req, res) {
  const product = await productsService.create(req.user.businessId, req.user.id, req.validated.body);
  res.status(201).json(product);
}

export async function updateProduct(req, res) {
  const product = await productsService.update(
    req.user.businessId,
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(200).json(product);
}

export async function getVariantByCode(req, res) {
  const result = await productsService.getVariantByCode(req.user.businessId, req.validated.params.code);
  res.status(200).json(hideCosts(req.user, result));
}

export async function searchVariants(req, res) {
  const result = await productsService.searchVariants(req.user.businessId, req.validated.query);
  res.status(200).json(hideCosts(req.user, result));
}
