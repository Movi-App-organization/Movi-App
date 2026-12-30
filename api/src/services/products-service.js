import { AppError } from '../utils/AppError.js';
import { normalizePrice, toCents, fromCents } from '../utils/money.js';
import { generateVariantCode } from '../utils/codeGenerator.js';
import { MOVEMENT_TYPES, BUSINESS_UTC_OFFSET } from '../constants/enums.js';
import { withTransaction, pool } from '../config/db.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as categoriesRepository from '../repositories/categories-repository.js';
import * as attributesRepository from '../repositories/attributes-repository.js';
import * as purchasesRepository from '../repositories/purchases-repository.js';
import * as stockService from './stock-service.js';
import { movementRef } from '../utils/refs.js';
import { productActiveChange } from '../utils/product-active.js';
import { nameKey } from '../validators/products-validator.js';

export const MAX_VARIANTS_PER_PRODUCT = 200;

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

function groupValuesByVariant(valueRows) {
  const valuesByVariant = new Map();
  for (const row of valueRows) {
    const list = valuesByVariant.get(row.variantId) ?? [];
    list.push({
      attributeId: row.attributeId,
      attributeName: row.attributeName,
      attributeValueId: row.attributeValueId,
      value: row.value,
    });
    valuesByVariant.set(row.variantId, list);
  }
  return valuesByVariant;
}

// Atributos del producto con los valores que usan sus variantes ACTIVAS, en orden de creación.
function summarizeAttributes(variants) {
  const byAttribute = new Map();
  for (const variant of variants.filter((v) => v.active)) {
    for (const val of variant.values) {
      const entry = byAttribute.get(val.attributeId) ?? { name: val.attributeName, values: new Map() };
      entry.values.set(val.attributeValueId, val.value);
      byAttribute.set(val.attributeId, entry);
    }
  }
  return [...byAttribute.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, entry]) => ({
      name: entry.name,
      values: [...entry.values.entries()].sort(([a], [b]) => a - b).map(([, value]) => value),
    }));
}

// Resumen de variantes activas: cantidad, unidades y rango de precios. Un producto sin variantes
// activas (por ejemplo, con el alta anulada) cuenta 0 unidades y queda "out".
function summarizeStock(variants) {
  const active = variants.filter((v) => v.active);
  const totalStock = active.reduce((sum, v) => sum + v.stock, 0);
  const cents = active.map((v) => toCents(v.price));
  return {
    variantCount: active.length,
    totalStock,
    outOfStockCount: active.filter((v) => v.stock === 0).length,
    stockStatus: totalStock === 0 ? 'out' : 'ok',
    minPrice: cents.length ? fromCents(Math.min(...cents)) : null,
    maxPrice: cents.length ? fromCents(Math.max(...cents)) : null,
    attributes: summarizeAttributes(variants),
  };
}

async function hydrateProduct(businessId, product, conn = pool) {
  const variants = await variantsRepository.findByProductIds([product.id], businessId, conn);
  const valueRows = await variantsRepository.findValuesByVariantIds(
    variants.map((v) => v.id),
    businessId,
    conn,
  );
  const category = await categoriesRepository.findById(product.categoryId, businessId, conn);

  const valuesByVariant = groupValuesByVariant(valueRows);
  const withValues = variants.map((variant) => ({
    id: variant.id,
    code: variant.code,
    price: variant.price,
    cost: variant.cost,
    stock: variant.stock,
    active: variant.active,
    values: valuesByVariant.get(variant.id) ?? [],
  }));

  return {
    id: product.id,
    name: product.name,
    active: product.active,
    categoryId: product.categoryId,
    categoryName: category?.name ?? null,
    ...summarizeStock(withValues),
    variants: withValues,
  };
}

async function movementInfo(businessId, movementId, type, conn) {
  const createdAt = await movementsRepository.findCreatedAt(movementId, businessId, conn);
  return { id: movementId, ref: movementRef(type, movementId), createdAt };
}

// --- Alta por nombres: atributos y valores se buscan o crean en la misma transacción ---

// Convierte { attributes, variants[].values } en variants[].valueIds. Solo crea los valores que usa
// alguna variante. Las altas concurrentes no se pisan: se crea en orden alfabético y con
// "ON DUPLICATE KEY", así dos pedidos con el mismo atributo nuevo terminan usando el mismo.
async function resolveNamedVariants(businessId, attributes, variants, conn) {
  const attributeByKey = new Map(attributes.map((a) => [nameKey(a.name), a]));
  const usedValues = new Map(attributes.map((a) => [nameKey(a.name), new Map()]));

  for (const variant of variants) {
    for (const [attrName, value] of Object.entries(variant.values ?? {})) {
      usedValues.get(nameKey(attrName)).set(nameKey(value), value);
    }
  }

  const attributeIdByKey = new Map();
  const valueIdByKey = new Map();
  const orderedKeys = [...attributeByKey.keys()].sort();

  for (const key of orderedKeys) {
    const declared = attributeByKey.get(key);
    const attributeId = await attributesRepository.findOrCreateByName({ businessId, name: declared.name }, conn);
    attributeIdByKey.set(key, attributeId);

    // El valor se guarda como lo declaró el atributo, no como lo escribió una variante.
    const declaredValues = new Map(declared.values.map((v) => [nameKey(v), v]));
    for (const valueKey of [...usedValues.get(key).keys()].sort()) {
      const valueId = await attributesRepository.findOrCreateValue(
        { businessId, attributeId, value: declaredValues.get(valueKey) },
        conn,
      );
      valueIdByKey.set(`${key}\u0000${valueKey}`, valueId);
    }
  }

  // Dos nombres distintos que la base considera iguales terminarían en el mismo id.
  if (new Set(attributeIdByKey.values()).size !== attributeIdByKey.size) {
    throw AppError.badRequest('Hay atributos repetidos en el pedido', 'VALIDATION_ERROR', [
      { path: 'attributes', message: 'Hay atributos repetidos' },
    ]);
  }
  if (new Set(valueIdByKey.values()).size !== valueIdByKey.size) {
    throw AppError.badRequest('Hay valores repetidos en el pedido', 'VALIDATION_ERROR', [
      { path: 'attributes', message: 'Hay valores repetidos dentro de un atributo' },
    ]);
  }

  return variants.map((variant) => ({
    valueIds: Object.entries(variant.values ?? {}).map(
      ([attrName, value]) => valueIdByKey.get(`${nameKey(attrName)}\u0000${nameKey(value)}`),
    ),
    price: variant.price,
    cost: variant.cost,
  }));
}

// Escribe el producto, sus variantes (con sus códigos) y el movimiento de alta, dentro de la transacción
// de quien llama. Las variantes llegan con valueIds y la categoría ya validada. Lo usan el alta y la
// importación.
export async function insertProduct(conn, businessId, userId, { name, categoryId, variants, reason = null }) {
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

  const normalizedVariants = variants.map((v) => ({
    ...v,
    price: normalizePrice(v.price),
    cost: normalizePrice(v.cost),
  }));

  const productId = await productsRepository.create({ businessId, categoryId, name }, conn);

  const createdVariants = [];
  for (let i = 0; i < normalizedVariants.length; i += 1) {
    const sequence = i + 1;
    const code = generateVariantCode(productId, sequence);
    const variantId = await variantsRepository.create(
      { businessId, productId, code, price: normalizedVariants[i].price, cost: normalizedVariants[i].cost },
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
    });
  }

  const movementId = await movementsRepository.create(
    {
      businessId,
      userId,
      type: MOVEMENT_TYPES.PRODUCT_CREATE,
      reason,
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

  return { productId, movementId };
}

export async function create(businessId, userId, { name, categoryId, attributes, variants: variantsInput }) {
  return withTransaction(async (conn) => {
    await assertCategoryBelongsToBusiness(categoryId, businessId, conn);

    const byNames = attributes !== undefined || variantsInput.some((v) => v.values !== undefined);
    const variants = byNames
      ? await resolveNamedVariants(businessId, attributes ?? [], variantsInput, conn)
      : variantsInput.map((v) => ({ ...v, valueIds: v.valueIds ?? [] }));

    const { productId, movementId } = await insertProduct(conn, businessId, userId, { name, categoryId, variants });

    const product = await productsRepository.findById(productId, businessId, conn);
    return {
      ...(await hydrateProduct(businessId, product, conn)),
      movement: await movementInfo(businessId, movementId, MOVEMENT_TYPES.PRODUCT_CREATE, conn),
    };
  }, { readCommitted: true });
}

export async function update(businessId, userId, productId, body) {
  return withTransaction(async (conn) => {
    const product = await productsRepository.findByIdForUpdate(productId, businessId, conn);
    if (!product) {
      throw AppError.notFound();
    }
    if (body.active === true && (await movementsRepository.isProductCreationVoided(businessId, productId, conn))) {
      throw AppError.conflict('La creación del producto está anulada: recuperala primero', 'PRODUCT_VOIDED', {
        productId,
      });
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
    // Se bloquean todas las del producto (y las del body) antes de leerlas o modificarlas.
    const productVariants = await variantsRepository.findByProductIds([productId], businessId, conn);
    const variantIdsToLock = [
      ...new Set([...productVariants.map((v) => v.id), ...(body.variants?.update ?? []).map((upd) => upd.id)]),
    ];
    const locked = await variantsRepository.findByIdsForUpdate(variantIdsToLock, businessId, conn);
    const before = { active: product.active, variants: locked.filter((v) => v.productId === productId) };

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

    // No se suma stock a algo dado de baja, salvo que este mismo pedido lo reactive.
    const incoming = (body.variants?.update ?? []).filter(
      (upd) => upd.stockAdjustment > 0 && existingVariants.some((v) => v.id === upd.id),
    );
    const blockedMessage = 'No se puede sumar stock a algo dado de baja. Reactivalo primero.';
    if (incoming.length > 0 && !product.active && body.active !== true) {
      throw AppError.conflict(blockedMessage, 'PRODUCT_INACTIVE', [{ productId, name: product.name }]);
    }
    const stillInactive = incoming
      .filter((upd) => upd.active !== true && !existingVariants.find((v) => v.id === upd.id).active)
      .map((upd) => ({ id: upd.id, productId }));
    if (stillInactive.length > 0) {
      throw await stockService.inactiveVariantsError(conn, businessId, stillInactive, blockedMessage);
    }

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

        // El costo anterior queda en el movimiento: details.variantsUpdated[].changes.cost.before
        if (upd.cost !== undefined) {
          const normalized = normalizePrice(upd.cost);
          if (normalized !== existing.cost) {
            variantChanges.cost = { before: existing.cost, after: normalized };
            await variantsRepository.updateCost(upd.id, businessId, normalized, conn);
          }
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
      const addInput = body.variants.add.map((v) => ({ ...v, valueIds: v.valueIds ?? [] }));
      const totalAfter = existingVariants.length + addInput.length;
      if (totalAfter > MAX_VARIANTS_PER_PRODUCT) {
        throw AppError.badRequest(
          `Máximo ${MAX_VARIANTS_PER_PRODUCT} variantes por producto`,
          'TOO_MANY_VARIANTS',
        );
      }

      const allNewValueIds = [...new Set(addInput.flatMap((v) => v.valueIds))];
      const attributeByValueId = await resolveValueAttributeMap(allNewValueIds, businessId, conn);

      assertOneValuePerAttribute(addInput, attributeByValueId, ['variants', 'add']);

      if (totalAfter > 1) {
        addInput.forEach((v, index) => {
          if (v.valueIds.length === 0) {
            throw AppError.badRequest(
              'valueIds no puede estar vacío cuando el producto tiene más de una variante',
              'EMPTY_VALUE_IDS',
              { path: ['variants', 'add', index, 'valueIds'] },
            );
          }
        });
      }

      const addedSignatures = addInput.map((v) =>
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

      assertNoDuplicateCombosWithinInput(addInput, ['variants', 'add']);

      addInput.forEach((v, index) => {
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

      for (const v of addInput) {
        const normalizedPrice = normalizePrice(v.price);
        const { code, nextSequence: afterSequence } = await generateFreeCode(
          productId,
          nextSequence,
          businessId,
          conn,
        );
        nextSequence = afterSequence;

        const variantId = await variantsRepository.create(
          { businessId, productId, code, price: normalizedPrice, cost: normalizePrice(v.cost) },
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
        });
      }
    }

    // Con el stock final: un pedido puede ajustar a 0 y dar de baja a la vez.
    await stockService.assertDeactivationAllowed(conn, businessId, productId, before);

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

    const updatedProduct = await productsRepository.findById(productId, businessId, conn);
    return {
      ...(await hydrateProduct(businessId, updatedProduct, conn)),
      movement: await movementInfo(businessId, movementId, MOVEMENT_TYPES.PRODUCT_EDIT, conn),
    };
  });
}

export async function list(businessId, { q, categoryId, active, stock, page, limit }) {
  const { total, items, shortageCount } = await productsRepository.search({
    businessId,
    q,
    categoryId,
    active,
    stock,
    page,
    limit,
  });

  const ids = items.map((item) => item.id);
  const variants = ids.length > 0 ? await variantsRepository.findByProductIds(ids, businessId) : [];
  const valueRows =
    variants.length > 0 ? await variantsRepository.findValuesByVariantIds(variants.map((v) => v.id), businessId) : [];
  const valuesByVariant = groupValuesByVariant(valueRows);

  const variantsByProduct = new Map();
  for (const variant of variants) {
    const list2 = variantsByProduct.get(variant.productId) ?? [];
    list2.push({
      id: variant.id,
      code: variant.code,
      price: variant.price,
      stock: variant.stock,
      active: variant.active,
      values: valuesByVariant.get(variant.id) ?? [],
    });
    variantsByProduct.set(variant.productId, list2);
  }

  const totals = await productsRepository.totals(businessId);
  // Con stock=low, además, cuáles son las variantes en falta de cada producto.
  const shortage =
    stock === 'low'
      ? Map.groupBy(await variantsRepository.findShortageByProductIds(ids, businessId), (v) => v.productId)
      : null;
  const labels = shortage ? variantLabels(valueRows) : null;

  return {
    items: items.map((item) => {
      const productVariants = variantsByProduct.get(item.id) ?? [];
      return {
        id: item.id,
        name: item.name,
        active: item.active,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        variantCount: item.variantCount,
        totalStock: item.totalStock,
        outOfStockCount: item.outOfStockCount,
        stockStatus: item.totalStock === 0 ? 'out' : 'ok',
        minPrice: item.minPrice,
        maxPrice: item.maxPrice,
        attributes: summarizeAttributes(productVariants),
        variants: productVariants,
        ...(shortage
          ? {
              shortageVariants: (shortage.get(item.id) ?? []).map((v) => ({
                variantId: v.id,
                label: labels.get(v.id) ?? '',
                stock: v.stock,
              })),
            }
          : {}),
      };
    }),
    page,
    limit,
    total,
    ...(shortageCount !== undefined ? { shortageCount } : {}),
    totals,
  };
}

// Mes calendario en hora del negocio (offset fijo) como rango UTC [desde, hasta).
export function monthRangeUtc(now = new Date()) {
  const offsetHours = Number(BUSINESS_UTC_OFFSET.slice(0, 3)); // -3
  const local = new Date(now.getTime() + offsetHours * 3600 * 1000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const shift = -offsetHours * 3600 * 1000;
  return {
    fromUtc: new Date(Date.UTC(year, month, 1) + shift),
    toUtc: new Date(Date.UTC(year, month + 1, 1) + shift),
  };
}

const HISTORY_LIMIT = 10;

// Etiqueta de una variante sin el nombre del producto: "M · Negro" ("" si no tiene valores).
export function variantLabels(valueRows) {
  const byVariant = new Map();
  for (const row of valueRows) {
    const list = byVariant.get(row.variantId) ?? [];
    list.push(row);
    byVariant.set(row.variantId, list);
  }
  return new Map(
    [...byVariant.entries()].map(([id, rows]) => [
      id,
      rows
        .sort((a, b) => a.attributeId - b.attributeId)
        .map((r) => r.value)
        .join(' · '),
    ]),
  );
}

// Cambios de una edición, listos para que el front arme el texto: categoría con nombre y stock con
// antes y después.
export function describeChanges(details, labels, categoryNames) {
  const changes = [];
  const info = details ?? {};
  const fields = info.changes ?? {};

  if (fields.name) changes.push({ field: 'name', before: fields.name.before, after: fields.name.after });
  if (fields.categoryId) {
    changes.push({
      field: 'category',
      before: categoryNames.get(fields.categoryId.before) ?? null,
      after: categoryNames.get(fields.categoryId.after) ?? null,
    });
  }
  if (fields.active) changes.push({ field: 'active', before: fields.active.before, after: fields.active.after });

  for (const updated of info.variantsUpdated ?? []) {
    const variantLabel = labels.get(updated.variantId) ?? '';
    for (const [field, change] of Object.entries(updated.changes ?? {})) {
      changes.push({
        field: field === 'active' ? 'variantActive' : field,
        variantLabel,
        before: change.before,
        after: change.after,
      });
    }
  }
  for (const stock of info.stockChanges ?? []) {
    changes.push({
      field: 'stock',
      variantLabel: labels.get(stock.variantId) ?? '',
      before: stock.before,
      after: stock.after,
    });
  }
  for (const added of info.variantsAdded ?? []) {
    changes.push({ field: 'variantAdded', variantLabel: labels.get(added.variantId) ?? '', before: null, after: added.price });
  }
  return changes;
}

// Efecto del movimiento sobre el stock de ESTE producto, con signo.
function stockUnits(movement, items, productVariantIds) {
  if (movement.type === MOVEMENT_TYPES.PRODUCT_EDIT || movement.type === MOVEMENT_TYPES.PRODUCT_CREATE) {
    const adjustments = (movement.details?.stockChanges ?? [])
      .filter((c) => productVariantIds.has(c.variantId))
      .reduce((sum, c) => sum + c.delta, 0);
    const initial = items.reduce((sum, i) => sum + i.quantity, 0);
    return adjustments + initial;
  }
  const quantity = items.reduce((sum, i) => {
    if (movement.type === MOVEMENT_TYPES.RETURN && !i.restock) return sum;
    // Un encargo sin entregar todavía no descontó stock.
    if (i.isBackorder && !i.isDelivered) return sum;
    return sum + i.quantity;
  }, 0);
  const negative = movement.type === MOVEMENT_TYPES.SALE || movement.type === MOVEMENT_TYPES.STOCK_OUT;
  return negative ? -quantity : quantity;
}

async function buildHistory(businessId, productId, variantIds, limit = HISTORY_LIMIT) {
  const movements = await movementsRepository.findProductHistory(businessId, productId, limit);
  const items = await movementsRepository.findProductItems(
    businessId,
    productId,
    movements.map((m) => m.id),
  );
  const itemsByMovement = new Map();
  for (const item of items) {
    const list = itemsByMovement.get(item.movementId) ?? [];
    list.push(item);
    itemsByMovement.set(item.movementId, list);
  }

  const labelRows = await variantsRepository.findValuesByVariantIds([...variantIds], businessId);
  const labels = variantLabels(labelRows);
  // Una sola consulta para los nombres de categoría de todas las ediciones.
  const needsCategories = movements.some((m) => m.details?.changes?.categoryId);
  const categoryNames = new Map(
    needsCategories ? (await categoriesRepository.findAllByBusiness(businessId)).map((c) => [c.id, c.name]) : [],
  );

  const history = [];
  for (const movement of movements) {
    const isEdit = movement.type === MOVEMENT_TYPES.PRODUCT_EDIT;
    history.push({
      id: movement.id,
      ref: movementRef(movement.type, movement.id),
      type: movement.type,
      status: movement.status,
      userId: movement.userId,
      userName: movement.userName,
      reason: movement.reason,
      createdAt: movement.createdAt,
      units: stockUnits(movement, itemsByMovement.get(movement.id) ?? [], variantIds),
      changes: isEdit ? describeChanges(movement.details, labels, categoryNames) : [],
      ...(isEdit ? { productActive: productActiveChange(movement.details) } : {}),
    });
  }
  return history;
}

// El historial del detalle, con el tope que pida quien lo usa (la exportación lo quiere completo).
export async function getHistory(businessId, productId, limit) {
  if (!(await productsRepository.findById(productId, businessId))) {
    throw AppError.notFound();
  }
  const variants = await variantsRepository.findByProductIds([productId], businessId);
  return buildHistory(businessId, productId, new Set(variants.map((v) => v.id)), limit);
}

export async function getById(businessId, id, { now = new Date() } = {}) {
  const product = await productsRepository.findById(id, businessId);
  if (!product) {
    throw AppError.notFound();
  }

  const detail = await hydrateProduct(businessId, product);
  const variantIds = new Set(detail.variants.map((v) => v.id));
  const { fromUtc, toUtc } = monthRangeUtc(now);
  const { sold, returned } = await movementsRepository.soldAndReturnedUnits(businessId, id, fromUtc, toUtc);

  return {
    ...detail,
    creationVoided: await movementsRepository.isProductCreationVoided(businessId, id, pool),
    createdAt: await movementsRepository.findProductCreatedAt(businessId, id),
    soldThisMonth: Math.max(0, sold - returned),
    history: await buildHistory(businessId, id, variantIds),
  };
}

// reserved = encargado y sin entregar; available = lo que se puede vender sin encargo.
const availability = (stock, reserved = 0) => ({ reserved, available: Math.max(0, stock - reserved) });

export async function searchVariants(businessId, { q, limit }) {
  const rows = await variantsRepository.search(businessId, { q, limit });
  const valueRows = await variantsRepository.findValuesByVariantIds(
    rows.map((row) => row.id),
    businessId,
  );
  const labels = variantLabels(valueRows);
  const purchaseCosts = await purchasesRepository.findLastPurchaseCosts(rows.map((row) => row.id), businessId);
  const reserved = await variantsRepository.findReservedUnits(rows.map((row) => row.id), businessId);

  return rows.map((row) => ({
    variantId: row.id,
    productId: row.productId,
    productName: row.productName,
    label: labels.get(row.id) ?? '',
    code: row.code,
    price: row.price,
    cost: row.cost,
    purchaseCost: purchaseCosts.get(row.id) ?? row.cost,
    stock: row.stock,
    ...availability(row.stock, reserved.get(row.id)),
  }));
}

export async function getVariantByCode(businessId, code) {
  const variant = await variantsRepository.findByCode(code, businessId);
  if (!variant) {
    throw AppError.notFound();
  }

  const product = await productsRepository.findById(variant.productId, businessId);
  const values = await variantsRepository.findValuesByVariantIds([variant.id], businessId);
  const purchaseCosts = await purchasesRepository.findLastPurchaseCosts([variant.id], businessId);
  const reserved = await variantsRepository.findReservedUnits([variant.id], businessId);

  return {
    variant: {
      id: variant.id,
      code: variant.code,
      price: variant.price,
      cost: variant.cost,
      purchaseCost: purchaseCosts.get(variant.id) ?? variant.cost,
      stock: variant.stock,
      ...availability(variant.stock, reserved.get(variant.id)),
      active: variant.active,
      values: values.map((v) => ({ attributeId: v.attributeId, attributeValueId: v.attributeValueId, value: v.value })),
    },
    product,
  };
}
