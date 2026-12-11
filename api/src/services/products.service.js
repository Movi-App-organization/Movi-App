import { AppError } from '../utils/AppError.js';
import { normalizePrice } from '../utils/money.js';
import { generateVariantCode } from '../utils/codeGenerator.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as productsRepository from '../repositories/products.repository.js';
import * as variantsRepository from '../repositories/variants.repository.js';
import * as movementsRepository from '../repositories/movements.repository.js';
import * as categoriesRepository from '../repositories/categories.repository.js';
import * as attributesRepository from '../repositories/attributes.repository.js';
import * as stockService from './stock.service.js';

const MAX_VARIANTS_PER_PRODUCT = 200;

function comboSignature(valueIds) {
  return [...valueIds].sort((a, b) => a - b).join(',');
}

function attributeSetSignature(attributeIds) {
  return [...new Set(attributeIds)].sort((a, b) => a - b).join(',');
}

function invalidReference(message, details) {
  return new AppError(message, 422, 'INVALID_REFERENCE', details);
}

async function assertCategoryBelongsToBusiness(categoryId, businessId, conn) {
  const category = await categoriesRepository.findById(categoryId, businessId, conn);
  if (!category) {
    throw invalidReference('categoryId no pertenece al negocio', { categoryId });
  }
}

async function resolveValueAttributeMap(valueIds, businessId, conn) {
  if (valueIds.length === 0) return new Map();

  const found = await attributesRepository.findValuesByIds(valueIds, businessId, conn);
  if (found.length !== valueIds.length) {
    const foundIds = new Set(found.map((row) => row.id));
    const missing = valueIds.filter((id) => !foundIds.has(id));
    throw invalidReference('Algunos valueIds no pertenecen al negocio', { valueIds: missing });
  }

  return new Map(found.map((row) => [row.id, row.attributeId]));
}

function assertOneValuePerAttribute(variantsInput, attributeByValueId, basePath) {
  variantsInput.forEach((variant, index) => {
    const attributeIds = variant.valueIds.map((id) => attributeByValueId.get(id));
    if (new Set(attributeIds).size !== attributeIds.length) {
      throw AppError.badRequest(
        `La variante en la posición ${index} tiene más de un valor del mismo atributo`,
        'INVALID_VARIANT_ATTRIBUTES',
        { path: [...basePath, index] },
      );
    }
  });
}

function assertNoDuplicateCombosWithinInput(variantsInput, basePath) {
  const seen = new Set();
  variantsInput.forEach((variant, index) => {
    const combo = comboSignature(variant.valueIds);
    if (seen.has(combo)) {
      throw AppError.conflict('Combinación de variante repetida en el body', 'DUPLICATE', {
        path: [...basePath, index],
      });
    }
    seen.add(combo);
  });
}

async function generateFreeCode(productId, startSequence, businessId, conn) {
  let sequence = startSequence;
  let code = generateVariantCode(productId, sequence);

  while (await variantsRepository.existsByCode(code, businessId, conn)) {
    sequence += 1;
    code = generateVariantCode(productId, sequence);
  }

  return { code, nextSequence: sequence + 1 };
}

async function hydrateProduct(businessId, product, conn = pool) {
  const variants = await variantsRepository.findByProductIds([product.id], businessId, conn);
  const valueRows = await variantsRepository.findValuesByVariantIds(
    variants.map((v) => v.id),
    businessId,
    conn,
  );

  const valuesByVariant = new Map();
  for (const row of valueRows) {
    const list = valuesByVariant.get(row.variantId) ?? [];
    list.push({ attributeId: row.attributeId, attributeValueId: row.attributeValueId, value: row.value });
    valuesByVariant.set(row.variantId, list);
  }

  return {
    id: product.id,
    name: product.name,
    active: product.active,
    categoryId: product.categoryId,
    variants: variants.map((variant) => ({
      id: variant.id,
      code: variant.code,
      price: variant.price,
      stock: variant.stock,
      active: variant.active,
      values: valuesByVariant.get(variant.id) ?? [],
    })),
  };
}

export async function create(businessId, userId, { name, categoryId, variants }) {
  return withTransaction(async (conn) => {
    await assertCategoryBelongsToBusiness(categoryId, businessId, conn);

    const allValueIds = [...new Set(variants.flatMap((v) => v.valueIds))];
    const attributeByValueId = await resolveValueAttributeMap(allValueIds, businessId, conn);

    assertOneValuePerAttribute(variants, attributeByValueId, ['variants']);

    const signatures = variants.map((v) =>
      attributeSetSignature(v.valueIds.map((id) => attributeByValueId.get(id))),
    );
    if (new Set(signatures).size > 1) {
      throw AppError.badRequest(
        'Todas las variantes deben usar el mismo conjunto de atributos',
        'INCONSISTENT_ATTRIBUTES',
      );
    }

    assertNoDuplicateCombosWithinInput(variants, ['variants']);

    const normalizedVariants = variants.map((v) => ({ ...v, price: normalizePrice(v.price) }));

    const productId = await productsRepository.create({ businessId, categoryId, name }, conn);

    const createdVariants = [];
    for (let i = 0; i < normalizedVariants.length; i += 1) {
      const sequence = i + 1;
      const code = generateVariantCode(productId, sequence);
      const variantId = await variantsRepository.create(
        { businessId, productId, code, price: normalizedVariants[i].price },
        conn,
      );
      if (normalizedVariants[i].valueIds.length > 0) {
        await variantsRepository.createValues(businessId, variantId, normalizedVariants[i].valueIds, conn);
      }
      createdVariants.push({
        variantId,
        code,
        price: normalizedVariants[i].price,
        valueIds: normalizedVariants[i].valueIds,
        initialStock: normalizedVariants[i].initialStock,
      });
    }

    const movementId = await movementsRepository.create(
      {
        businessId,
        userId,
        type: MOVEMENT_TYPES.PRODUCT_CREATE,
        reason: null,
        details: {
          productId,
          name,
          categoryId,
          variants: createdVariants.map(({ variantId, code, price, valueIds }) => ({
            variantId,
            code,
            price,
            valueIds,
          })),
        },
      },
      conn,
    );

    const stockItems = createdVariants
      .filter((v) => v.initialStock > 0)
      .map((v) => ({ variantId: v.variantId, quantity: v.initialStock, unitPrice: v.price }));

    if (stockItems.length > 0) {
      await movementsRepository.createItems(businessId, movementId, stockItems, conn);
      await stockService.increase(
        conn,
        businessId,
        stockItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
      );
    }

    const product = await productsRepository.findById(productId, businessId, conn);
    return hydrateProduct(businessId, product, conn);
  });
}

export async function update(businessId, userId, productId, body) {
  return withTransaction(async (conn) => {
    const product = await productsRepository.findByIdForUpdate(productId, businessId, conn);
    if (!product) {
      throw AppError.notFound();
    }

    const changes = {};
    const fieldsToUpdate = {};

    if (body.name !== undefined && body.name !== product.name) {
      changes.name = { before: product.name, after: body.name };
      fieldsToUpdate.name = body.name;
    }

    if (body.categoryId !== undefined && body.categoryId !== product.categoryId) {
      await assertCategoryBelongsToBusiness(body.categoryId, businessId, conn);
      changes.categoryId = { before: product.categoryId, after: body.categoryId };
      fieldsToUpdate.categoryId = body.categoryId;
    }

    if (body.active !== undefined && body.active !== product.active) {
      changes.active = { before: product.active, after: body.active };
      fieldsToUpdate.active = body.active;
    }

    if (Object.keys(fieldsToUpdate).length > 0) {
      await productsRepository.updateFields(productId, businessId, fieldsToUpdate, conn);
    }

    // Orden de bloqueo: producto -> variantes por id, igual que stock.service y la anulación.
    // Se bloquean todas antes de leerlas o modificarlas en el orden del body.
    const variantIdsToUpdate = (body.variants?.update ?? []).map((upd) => upd.id);
    await variantsRepository.findByIdsForUpdate(variantIdsToUpdate, businessId, conn);

    const existingVariants = await variantsRepository.findByProductIds([productId], businessId, conn);
    const existingValueRows = await variantsRepository.findValuesByVariantIds(
      existingVariants.map((v) => v.id),
      businessId,
      conn,
    );

    const existingValueIdsByVariant = new Map();
    const existingAttributeIdsByVariant = new Map();
    for (const row of existingValueRows) {
      const valueIds = existingValueIdsByVariant.get(row.variantId) ?? [];
      valueIds.push(row.attributeValueId);
      existingValueIdsByVariant.set(row.variantId, valueIds);

      const attrIds = existingAttributeIdsByVariant.get(row.variantId) ?? [];
      attrIds.push(row.attributeId);
      existingAttributeIdsByVariant.set(row.variantId, attrIds);
    }

    const existingCombos = new Map(
      existingVariants.map((v) => [comboSignature(existingValueIdsByVariant.get(v.id) ?? []), v]),
    );
    const existingAttributeSignature =
      existingVariants.length > 0
        ? attributeSetSignature(existingAttributeIdsByVariant.get(existingVariants[0].id) ?? [])
        : null;

    const variantsUpdated = [];
    const stockChanges = [];

    if (body.variants?.update) {
      for (const upd of body.variants.update) {
        const existing = existingVariants.find((v) => v.id === upd.id);
        if (!existing) {
          throw AppError.notFound('Variante no encontrada', 'NOT_FOUND', { variantId: upd.id });
        }

        const variantChanges = {};

        if (upd.price !== undefined) {
          const normalized = normalizePrice(upd.price);
          if (normalized !== existing.price) {
            variantChanges.price = { before: existing.price, after: normalized };
            await variantsRepository.updatePrice(upd.id, businessId, normalized, conn);
          }
        }

        if (upd.code !== undefined && upd.code !== existing.code) {
          variantChanges.code = { before: existing.code, after: upd.code };
          await variantsRepository.updateCode(upd.id, businessId, upd.code, conn);
        }

        if (upd.active !== undefined && upd.active !== existing.active) {
          variantChanges.active = { before: existing.active, after: upd.active };
          await variantsRepository.updateActive(upd.id, businessId, upd.active, conn);
        }

        if (upd.stockAdjustment !== undefined) {
          const items = [{ variantId: upd.id, quantity: Math.abs(upd.stockAdjustment) }];
          const [result] =
            upd.stockAdjustment > 0
              ? await stockService.increase(conn, businessId, items)
              : await stockService.decrease(conn, businessId, items);
          stockChanges.push({
            variantId: upd.id,
            before: result.before,
            after: result.after,
            delta: upd.stockAdjustment,
          });
        }

        if (Object.keys(variantChanges).length > 0) {
          variantsUpdated.push({ variantId: upd.id, changes: variantChanges });
        }
      }
    }

    const variantsAdded = [];

    if (body.variants?.add && body.variants.add.length > 0) {
      const totalAfter = existingVariants.length + body.variants.add.length;
      if (totalAfter > MAX_VARIANTS_PER_PRODUCT) {
        throw AppError.badRequest(
          `Máximo ${MAX_VARIANTS_PER_PRODUCT} variantes por producto`,
          'TOO_MANY_VARIANTS',
        );
      }

      const allNewValueIds = [...new Set(body.variants.add.flatMap((v) => v.valueIds))];
      const attributeByValueId = await resolveValueAttributeMap(allNewValueIds, businessId, conn);

      assertOneValuePerAttribute(body.variants.add, attributeByValueId, ['variants', 'add']);

      if (totalAfter > 1) {
        body.variants.add.forEach((v, index) => {
          if (v.valueIds.length === 0) {
            throw AppError.badRequest(
              'valueIds no puede estar vacío cuando el producto tiene más de una variante',
              'EMPTY_VALUE_IDS',
              { path: ['variants', 'add', index, 'valueIds'] },
            );
          }
        });
      }

      const addedSignatures = body.variants.add.map((v) =>
        attributeSetSignature(v.valueIds.map((id) => attributeByValueId.get(id))),
      );
      const allSignatures = new Set(
        existingAttributeSignature !== null ? [existingAttributeSignature, ...addedSignatures] : addedSignatures,
      );
      if (allSignatures.size > 1) {
        throw AppError.badRequest(
          'Todas las variantes deben usar el mismo conjunto de atributos',
          'INCONSISTENT_ATTRIBUTES',
        );
      }

      assertNoDuplicateCombosWithinInput(body.variants.add, ['variants', 'add']);

      body.variants.add.forEach((v, index) => {
        const combo = comboSignature(v.valueIds);
        const clashing = existingCombos.get(combo);
        if (clashing) {
          if (!clashing.active) {
            throw AppError.conflict(
              'Existe una variante inactiva con esa combinación; reactivala',
              'DUPLICATE',
              { path: ['variants', 'add', index], variantId: clashing.id },
            );
          }
          throw AppError.conflict('Combinación de variante repetida', 'DUPLICATE', {
            path: ['variants', 'add', index],
            variantId: clashing.id,
          });
        }
      });

      let nextSequence = existingVariants.length + 1;

      for (const v of body.variants.add) {
        const normalizedPrice = normalizePrice(v.price);
        const { code, nextSequence: afterSequence } = await generateFreeCode(
          productId,
          nextSequence,
          businessId,
          conn,
        );
        nextSequence = afterSequence;

        const variantId = await variantsRepository.create(
          { businessId, productId, code, price: normalizedPrice },
          conn,
        );
        if (v.valueIds.length > 0) {
          await variantsRepository.createValues(businessId, variantId, v.valueIds, conn);
        }

        variantsAdded.push({
          variantId,
          code,
          price: normalizedPrice,
          valueIds: v.valueIds,
          initialStock: v.initialStock,
        });
      }
    }

    const movementId = await movementsRepository.create(
      {
        businessId,
        userId,
        type: MOVEMENT_TYPES.PRODUCT_EDIT,
        reason: body.reason,
        details: {
          productId,
          changes,
          variantsUpdated,
          variantsAdded: variantsAdded.map(({ variantId, code, price, valueIds }) => ({
            variantId,
            code,
            price,
            valueIds,
          })),
          stockChanges,
        },
      },
      conn,
    );

    const addedStockItems = variantsAdded
      .filter((v) => v.initialStock > 0)
      .map((v) => ({ variantId: v.variantId, quantity: v.initialStock, unitPrice: v.price }));

    if (addedStockItems.length > 0) {
      await movementsRepository.createItems(businessId, movementId, addedStockItems, conn);
      await stockService.increase(
        conn,
        businessId,
        addedStockItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
      );
    }

    const updatedProduct = await productsRepository.findById(productId, businessId, conn);
    return hydrateProduct(businessId, updatedProduct, conn);
  });
}

export async function list(businessId, { q, categoryId, active, page, limit }) {
  const { total, items } = await productsRepository.search({ businessId, q, categoryId, active, page, limit });

  const ids = items.map((item) => item.id);
  const variants = ids.length > 0 ? await variantsRepository.findByProductIds(ids, businessId) : [];
  const valueRows =
    variants.length > 0 ? await variantsRepository.findValuesByVariantIds(variants.map((v) => v.id), businessId) : [];

  const valuesByVariant = new Map();
  for (const row of valueRows) {
    const list2 = valuesByVariant.get(row.variantId) ?? [];
    list2.push({ attributeId: row.attributeId, attributeValueId: row.attributeValueId, value: row.value });
    valuesByVariant.set(row.variantId, list2);
  }

  const variantsByProduct = new Map();
  for (const variant of variants) {
    const list2 = variantsByProduct.get(variant.productId) ?? [];
    list2.push({ ...variant, values: valuesByVariant.get(variant.id) ?? [] });
    variantsByProduct.set(variant.productId, list2);
  }

  return {
    items: items.map((item) => ({ ...item, variants: variantsByProduct.get(item.id) ?? [] })),
    page,
    limit,
    total,
  };
}

export async function getById(businessId, id) {
  const product = await productsRepository.findById(id, businessId);
  if (!product) {
    throw AppError.notFound();
  }
  return hydrateProduct(businessId, product);
}

export async function getVariantByCode(businessId, code) {
  const variant = await variantsRepository.findByCode(code, businessId);
  if (!variant) {
    throw AppError.notFound();
  }

  const product = await productsRepository.findById(variant.productId, businessId);
  const values = await variantsRepository.findValuesByVariantIds([variant.id], businessId);

  return {
    variant: {
      id: variant.id,
      code: variant.code,
      price: variant.price,
      stock: variant.stock,
      active: variant.active,
      values: values.map((v) => ({ attributeId: v.attributeId, attributeValueId: v.attributeValueId, value: v.value })),
    },
    product,
  };
}
