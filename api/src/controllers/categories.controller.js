import * as categoriesService from '../services/categories.service.js';

export async function listCategories(req, res) {
  const categories = await categoriesService.list(req.user.businessId);
  res.status(200).json(categories);
}

export async function getCategory(req, res) {
  const category = await categoriesService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(category);
}

export async function createCategory(req, res) {
  const category = await categoriesService.create(req.user.businessId, req.validated.body.name);
  res.status(201).json(category);
}

export async function updateCategory(req, res) {
  const category = await categoriesService.updateName(
    req.user.businessId,
    req.validated.params.id,
    req.validated.body.name,
  );
  res.status(200).json(category);
}
