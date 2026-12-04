import { AppError } from '../utils/AppError.js';
import { withTransaction } from '../config/db.js';
import * as attributesRepository from '../repositories/attributes.repository.js';

export async function list(businessId) {
  return attributesRepository.findAllByBusiness(businessId);
}

export async function getById(businessId, id) {
  const attribute = await attributesRepository.findById(id, businessId);
  if (!attribute) {
    throw AppError.notFound();
  }
  return attribute;
}

export async function create(businessId, { name, values }) {
  if (!values || values.length === 0) {
    const id = await attributesRepository.create({ businessId, name });
    return { id, name, values: [] };
  }

  return withTransaction(async (conn) => {
    const id = await attributesRepository.create({ businessId, name }, conn);

    const createdValues = [];
    for (const value of values) {
      const valueId = await attributesRepository.createValue({ businessId, attributeId: id, value }, conn);
      createdValues.push({ id: valueId, value });
    }

    return { id, name, values: createdValues };
  });
}

export async function updateName(businessId, id, name) {
  const existing = await attributesRepository.findById(id, businessId);
  if (!existing) {
    throw AppError.notFound();
  }

  await attributesRepository.update(id, businessId, name);
  return { id, name, values: existing.values };
}

export async function addValue(businessId, attributeId, value) {
  const attribute = await attributesRepository.findById(attributeId, businessId);
  if (!attribute) {
    throw AppError.notFound();
  }

  const id = await attributesRepository.createValue({ businessId, attributeId, value });
  return { id, attributeId, value };
}

export async function updateValue(businessId, valueId, value) {
  const existing = await attributesRepository.findValueById(valueId, businessId);
  if (!existing) {
    throw AppError.notFound();
  }

  await attributesRepository.updateValue(valueId, businessId, value);
  return { id: valueId, attributeId: existing.attributeId, value };
}
