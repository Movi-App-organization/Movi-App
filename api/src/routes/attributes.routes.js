import { Router } from 'express';
import {
  listAttributes,
  getAttribute,
  createAttribute,
  updateAttribute,
  addAttributeValue,
  updateAttributeValue,
} from '../controllers/attributes.controller.js';
import { auth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  idParamSchema,
  attributeCreateSchema,
  attributePatchSchema,
  valueBodySchema,
} from '../validators/catalog.validator.js';

const attributesRouter = Router();

attributesRouter.get('/', auth, listAttributes);
attributesRouter.get('/:id', auth, validate({ params: idParamSchema }), getAttribute);
attributesRouter.post(
  '/',
  auth,
  requireRole('admin'),
  validate({ body: attributeCreateSchema }),
  createAttribute,
);
attributesRouter.patch(
  '/:id',
  auth,
  requireRole('admin'),
  validate({ params: idParamSchema, body: attributePatchSchema }),
  updateAttribute,
);
attributesRouter.post(
  '/:id/values',
  auth,
  requireRole('admin'),
  validate({ params: idParamSchema, body: valueBodySchema }),
  addAttributeValue,
);

const attributeValuesRouter = Router();

attributeValuesRouter.patch(
  '/:id',
  auth,
  requireRole('admin'),
  validate({ params: idParamSchema, body: valueBodySchema }),
  updateAttributeValue,
);

export default attributesRouter;
export { attributeValuesRouter };
