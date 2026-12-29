import { AppError } from '../utils/AppError.js';
import * as categoriesRepository from '../repositories/categories-repository.js';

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

export async function create(businessId, name, conn) {
  const id = await categoriesRepository.create({ businessId, name }, conn);
  return { id, name };
}

// Para quien crea categorías dentro de su propia transacción (la importación). Si otro pedido la crea al
// mismo tiempo, el INSERT espera y falla por duplicado: se usa la que quedó. Necesita READ COMMITTED,
// para que la segunda lectura la vea.
export async function findOrCreate(businessId, name, conn) {
  const existing = await categoriesRepository.findByName(name, businessId, conn);
  if (existing) return { ...existing, created: false };

  try {
    return { ...(await create(businessId, name, conn)), created: true };
  } catch (error) {
    if (error.errno !== 1062) throw error;
    return { ...(await categoriesRepository.findByName(name, businessId, conn)), created: false };
  }
}

export async function updateName(businessId, id, name) {
  const existing = await categoriesRepository.findById(id, businessId);
  if (!existing) {
    throw AppError.notFound();
  }

  await categoriesRepository.update(id, businessId, name);
  return { id, name };
}
