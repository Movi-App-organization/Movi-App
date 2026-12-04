import { AppError } from '../utils/AppError.js';
import * as categoriesRepository from '../repositories/categories.repository.js';

export async function list(businessId) {
  return categoriesRepository.findAllByBusiness(businessId);
}

export async function getById(businessId, id) {
  const category = await categoriesRepository.findById(id, businessId);
  if (!category) {
    throw AppError.notFound();
  }
  return category;
}

export async function create(businessId, name) {
  const id = await categoriesRepository.create({ businessId, name });
  return { id, name };
}

export async function updateName(businessId, id, name) {
  const existing = await categoriesRepository.findById(id, businessId);
  if (!existing) {
    throw AppError.notFound();
  }

  await categoriesRepository.update(id, businessId, name);
  return { id, name };
}
