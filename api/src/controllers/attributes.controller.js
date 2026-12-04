import * as attributesService from '../services/attributes.service.js';

export async function listAttributes(req, res) {
  const attributes = await attributesService.list(req.user.businessId);
  res.status(200).json(attributes);
}

export async function getAttribute(req, res) {
  const attribute = await attributesService.getById(req.user.businessId, req.validated.params.id);
  res.status(200).json(attribute);
}

export async function createAttribute(req, res) {
  const attribute = await attributesService.create(req.user.businessId, req.validated.body);
  res.status(201).json(attribute);
}

export async function updateAttribute(req, res) {
  const attribute = await attributesService.updateName(
    req.user.businessId,
    req.validated.params.id,
    req.validated.body.name,
  );
  res.status(200).json(attribute);
}

export async function addAttributeValue(req, res) {
  const value = await attributesService.addValue(
    req.user.businessId,
    req.validated.params.id,
    req.validated.body.value,
  );
  res.status(201).json(value);
}

export async function updateAttributeValue(req, res) {
  const value = await attributesService.updateValue(
    req.user.businessId,
    req.validated.params.id,
    req.validated.body.value,
  );
  res.status(200).json(value);
}
