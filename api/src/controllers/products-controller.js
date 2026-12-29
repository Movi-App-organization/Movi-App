import * as productsService from '../services/products-service.js';
import * as exportService from '../services/export-service.js';
import * as importService from '../services/import-service.js';
import { hideCosts } from '../utils/hide-costs.js';
import { sendCsv } from '../lib/csv.js';

export async function listProducts(req, res) {
  const result = await productsService.list(req.user.businessId, req.validated.query);
  res.status(200).json(result);
}

export async function exportProducts(req, res) {
  sendCsv(res, await exportService.products(req.user.businessId, req.validated.query));
}

export async function exportProductHistory(req, res) {
  sendCsv(res, await exportService.productHistory(req.user.businessId, req.validated.params.id));
}

export async function importTemplate(req, res) {
  sendCsv(res, { filename: 'plantilla-productos.csv', csv: await importService.template(req.user.businessId) });
}

export async function importProducts(req, res) {
  const { rows, createCategories } = req.validated.body;
  if (req.validated.query.dryRun === 'true') {
    res.status(200).json(await importService.preview(req.user.businessId, rows));
    return;
  }
  res.status(201).json(await importService.confirm(req.user.businessId, req.user.id, rows, createCategories));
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
