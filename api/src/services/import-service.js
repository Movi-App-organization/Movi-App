import { AppError } from '../utils/AppError.js';
import { isWholePesos } from '../utils/money.js';
import { toCsv } from '../lib/csv.js';
import { pool, withTransaction } from '../config/db.js';
import { movementRef } from '../utils/refs.js';
import { MOVEMENT_TYPES } from '../constants/enums.js';
import { nameKey } from '../validators/products-validator.js';
import { MAX_IMPORT_ROWS } from '../validators/import-validator.js';
import * as productsRepository from '../repositories/products-repository.js';
import * as categoriesRepository from '../repositories/categories-repository.js';
import * as attributesRepository from '../repositories/attributes-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import * as categoriesService from './categories-service.js';
import { insertProduct, MAX_VARIANTS_PER_PRODUCT } from './products-service.js';
import { insertStockIn } from './movements-service.js';

const REASON = 'Importación CSV';
const FIXED_BEFORE = ['producto', 'categoria'];
const FIXED_AFTER = ['precio', 'costo', 'stock'];
// Columnas que trae el export y no se pueden importar: los códigos los genera la API.
const RESERVED = new Set([...FIXED_BEFORE, ...FIXED_AFTER, 'codigo', 'activo']);
const MAX_PRODUCT_NAME = 150;
const MAX_CATEGORY_NAME = 100;
const MAX_ATTRIBUTE_TEXT = 50;
const MAX_ATTRIBUTES = 10;
const MAX_STOCK = 1_000_000;

export async function template(businessId) {
  const attributes = await attributesRepository.findAllByBusiness(businessId);
  const names = attributes.map((a) => a.name).filter((name) => !RESERVED.has(nameKey(name)));
  return toCsv([...FIXED_BEFORE, ...names, ...FIXED_AFTER], []);
}

// Lo que se puede validar mirando una sola fila. Una categoría desconocida es error solo si hay una lista
// de aprobadas (al confirmar) y no está en ella.
function checkRow(row, categories, approved, error) {
  const required = (field, value, message) => {
    if (value === '') error(row, field, 'REQUIRED', message);
  };
  required('producto', row.producto, 'Falta el nombre del producto');
  if (row.producto.length > MAX_PRODUCT_NAME) {
    error(row, 'producto', 'TOO_LONG', `El nombre no puede tener más de ${MAX_PRODUCT_NAME} caracteres`);
  }
  required('categoria', row.categoria, 'Falta la categoría');
  const category = categories.get(nameKey(row.categoria));
  let newCategory = null;
  if (row.categoria !== '' && !category) {
    if (row.categoria.length > MAX_CATEGORY_NAME) {
      error(row, 'categoria', 'TOO_LONG', `La categoría no puede tener más de ${MAX_CATEGORY_NAME} caracteres`);
    } else {
      newCategory = row.categoria;
      if (approved && !approved.has(nameKey(row.categoria))) {
        error(row, 'categoria', 'INVALID_CATEGORY', `No existe la categoría "${row.categoria}"`);
      }
    }
  }

  for (const [field, label] of [['precio', 'precio'], ['costo', 'costo']]) {
    required(field, row[field], `Falta el ${label}`);
    if (row[field] !== '' && !isWholePesos(row[field])) {
      error(row, field, 'INVALID_AMOUNT', `El ${label} tiene que ser en pesos enteros, sin puntos ni centavos (recibimos ${row[field]})`);
    }
  }

  const validStock = row.stock === '' || (/^\d+$/.test(row.stock) && Number(row.stock) <= MAX_STOCK);
  if (!validStock) {
    error(row, 'stock', 'INVALID_STOCK', `El stock tiene que ser un número entero de 0 a ${MAX_STOCK} (recibimos ${row.stock})`);
  }

  return { categoryId: category?.id, newCategory, stock: validStock ? Number(row.stock) : 0 };
}

// Los atributos de una fila, por clave sin mayúsculas ni tildes. Las celdas vacías no cuentan.
// Devuelve null si alguno está mal, para no sumar errores derivados.
function rowAttributes(row, error) {
  const attributes = new Map();
  let ok = true;
  const fail = (field, code, message) => {
    ok = false;
    error(row, field, code, message);
  };

  for (const [rawName, value] of Object.entries(row.attributes)) {
    const name = rawName.trim();
    if (value === '') continue;
    const key = nameKey(name);
    if (name === '') fail('attributes', 'REQUIRED', `Hay un valor ("${value}") en una columna sin nombre`);
    else if (RESERVED.has(key)) fail(name, 'RESERVED_COLUMN', `La columna "${name}" no se puede importar: sacala del archivo`);
    else if (name.length > MAX_ATTRIBUTE_TEXT || value.length > MAX_ATTRIBUTE_TEXT) {
      fail(name, 'TOO_LONG', `El atributo y su valor no pueden tener más de ${MAX_ATTRIBUTE_TEXT} caracteres`);
    } else if (attributes.has(key)) fail(name, 'DUPLICATE_ATTRIBUTE', `El atributo "${name}" está dos veces en la fila`);
    else attributes.set(key, { name, value });
  }

  if (attributes.size > MAX_ATTRIBUTES) {
    fail('attributes', 'TOO_MANY_ATTRIBUTES', `Un producto puede tener hasta ${MAX_ATTRIBUTES} atributos`);
  }
  return ok ? attributes : null;
}

// Valida todo el archivo contra lo que hay en la base, sin escribir. La vista previa y la confirmación
// usan esto mismo; al confirmar se vuelve a correr entero.
async function analyze(businessId, rows, conn, approved = null) {
  const categories = new Map(
    (await categoriesRepository.findAllByBusiness(businessId, conn)).map((c) => [nameKey(c.name), c]),
  );
  const existing = new Map(
    (await attributesRepository.findAllByBusiness(businessId, conn)).map((a) => [
      nameKey(a.name),
      { id: a.id, name: a.name, values: new Map(a.values.map((v) => [nameKey(v.value), v])) },
    ]),
  );
  const taken = new Map(
    (await productsRepository.findTakenNames(businessId, conn)).map((name) => [nameKey(name), name]),
  );

  const errors = [];
  const error = (row, field, code, message) => errors.push({ row: row.row, field, code, message });
  const products = new Map();
  // Atributos del archivo: el nombre y los valores que se van a guardar son los de la primera aparición.
  const attributes = new Map();
  // Categorías que no existen, con los productos que tienen alguna fila en cada una.
  const newCategories = new Map();
  let variantCount = 0;
  let units = 0;

  for (const row of rows) {
    const { categoryId, newCategory, stock } = checkRow(row, categories, approved, error);
    if (newCategory) {
      const key = nameKey(newCategory);
      const entry = newCategories.get(key) ?? { name: newCategory, products: new Set() };
      if (row.producto !== '') entry.products.add(nameKey(row.producto));
      newCategories.set(key, entry);
    }
    const own = rowAttributes(row, error);
    units += stock;
    if (row.producto === '') continue;
    variantCount += 1;

    for (const [key, { name, value }] of own ?? []) {
      const attribute = attributes.get(key) ?? { key, name: existing.get(key)?.name ?? name, values: new Map() };
      if (!attribute.values.has(nameKey(value))) attribute.values.set(nameKey(value), value);
      attributes.set(key, attribute);
    }

    const productKey = nameKey(row.producto);
    let product = products.get(productKey);
    if (!product) {
      product = {
        name: row.producto,
        categoryKey: nameKey(row.categoria),
        categoryId,
        attributeSet: own && [...own.keys()].sort().join('|'),
        combos: new Set(),
        variants: [],
      };
      products.set(productKey, product);
      if (taken.has(productKey)) {
        error(row, 'producto', 'DUPLICATE', `Ya existe un producto llamado "${taken.get(productKey)}"`);
      }
    } else if (row.categoria !== '' && nameKey(row.categoria) !== product.categoryKey) {
      error(row, 'categoria', 'CONFLICTING_CATEGORY', `"${product.name}" aparece con dos categorías distintas`);
    }

    product.variants.push({ row, attributes: own, stock });
    if (product.variants.length === MAX_VARIANTS_PER_PRODUCT + 1) {
      error(row, 'producto', 'TOO_MANY_VARIANTS', `Un producto puede tener hasta ${MAX_VARIANTS_PER_PRODUCT} variantes`);
    }
    if (!own) continue;

    product.attributeSet ??= [...own.keys()].sort().join('|');
    if ([...own.keys()].sort().join('|') !== product.attributeSet) {
      error(row, 'attributes', 'INCONSISTENT_ATTRIBUTES', `Todas las variantes de "${product.name}" tienen que usar los mismos atributos`);
      continue;
    }
    const combo = JSON.stringify([...own].map(([key, a]) => [key, nameKey(a.value)]).sort());
    if (product.combos.has(combo)) error(row, 'producto', 'DUPLICATE_ROW', `La variante de "${product.name}" está repetida`);
    product.combos.add(combo);
  }

  const byName = (a, b) => nameKey(a).localeCompare(nameKey(b));
  const newAttributes = [];
  const newValues = [];
  for (const [key, attribute] of attributes) {
    const current = existing.get(key);
    if (!current) newAttributes.push(attribute.name);
    for (const [valueKey, value] of attribute.values) {
      if (!current?.values.has(valueKey)) newValues.push({ attribute: attribute.name, value });
    }
  }

  return {
    errors: errors.sort((a, b) => a.row - b.row),
    summary: {
      products: products.size,
      variants: variantCount,
      units,
      newCategories: [...newCategories.values()]
        .map(({ name, products: names }) => ({ name, products: names.size }))
        .sort((a, b) => byName(a.name, b.name)),
      newAttributes: newAttributes.sort(byName),
      newValues: newValues.sort((a, b) => byName(a.attribute, b.attribute) || byName(a.value, b.value)),
    },
    products: [...products.values()],
    attributes,
    existing,
  };
}

// Busca o crea los atributos y valores del archivo, siempre en orden alfabético (así dos operaciones a
// la vez no se traban). Devuelve el id de cada valor.
async function resolveValueIds(businessId, attributes, existing, conn) {
  const valueIds = new Map();
  for (const key of [...attributes.keys()].sort()) {
    const attribute = attributes.get(key);
    const current = existing.get(key);
    const attributeId =
      current?.id ?? (await attributesRepository.findOrCreateByName({ businessId, name: attribute.name }, conn));
    for (const valueKey of [...attribute.values.keys()].sort()) {
      const id =
        current?.values.get(valueKey)?.id ??
        (await attributesRepository.findOrCreateValue(
          { businessId, attributeId, value: attribute.values.get(valueKey) },
          conn,
        ));
      valueIds.set(JSON.stringify([key, valueKey]), id);
    }
  }
  return valueIds;
}

function assertRowLimit(rows) {
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new AppError(`El archivo no puede tener más de ${MAX_IMPORT_ROWS} filas`, 413, 'TOO_MANY_ROWS');
  }
}

export async function preview(businessId, rows) {
  assertRowLimit(rows);
  const { errors, summary } = await analyze(businessId, rows, pool);
  return { ok: errors.length === 0, summary, errors };
}

function assertNoErrors(errors) {
  if (errors.length === 0) return;
  if (errors.every((e) => e.code === 'DUPLICATE')) {
    throw AppError.conflict('Hay productos que ya existen: no se guardó nada', 'DUPLICATE', errors);
  }
  throw AppError.badRequest('El archivo tiene errores: no se guardó nada', 'IMPORT_INVALID', errors);
}

// Todo o nada. El candado hace que dos importaciones del mismo negocio vayan de a una: como el nombre de
// producto no tiene índice único, sin esto las dos pasarían el control de duplicados.
export async function confirm(businessId, userId, rows, createCategories) {
  assertRowLimit(rows);
  return withTransaction(
    async (conn) => {
      const approved = new Set(createCategories.map(nameKey));
      const { errors, summary, products, attributes, existing } = await analyze(businessId, rows, conn, approved);
      assertNoErrors(errors);

      // En orden alfabético, como los atributos. El resumen queda solo con las que se crearon acá.
      const categoryIds = new Map();
      const created = [];
      for (const category of summary.newCategories) {
        const found = await categoriesService.findOrCreate(businessId, category.name, conn);
        categoryIds.set(nameKey(category.name), found.id);
        if (found.created) created.push(category);
      }
      const valueIds = await resolveValueIds(businessId, attributes, existing, conn);

      const stockItems = [];
      for (const product of products) {
        const { productId } = await insertProduct(conn, businessId, userId, {
          name: product.name,
          categoryId: product.categoryId ?? categoryIds.get(product.categoryKey),
          reason: REASON,
          variants: product.variants.map(({ row, attributes: own }) => ({
            valueIds: [...own].map(([key, a]) => valueIds.get(JSON.stringify([key, nameKey(a.value)]))),
            price: row.precio,
            cost: row.costo,
          })),
        });
        // Las variantes se crean en el orden de las filas, así que sus ids siguen ese orden.
        const variants = await variantsRepository.findByProductIds([productId], businessId, conn);
        variants
          .sort((a, b) => a.id - b.id)
          .forEach((variant, index) => {
            const { row, stock } = product.variants[index];
            if (stock > 0) stockItems.push({ variantId: variant.id, quantity: stock, unitCost: row.costo });
          });
      }

      const movementId = stockItems.length
        ? await insertStockIn(conn, businessId, userId, { reason: REASON, items: stockItems, recordPurchase: false })
        : null;

      return {
        ok: true,
        summary: { ...summary, newCategories: created },
        stockInRef: movementId === null ? null : movementRef(MOVEMENT_TYPES.STOCK_IN, movementId),
      };
    },
    { lock: `movi:import:${businessId}` },
  );
}
