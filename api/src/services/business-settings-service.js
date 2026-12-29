import * as businessSettingsRepository from '../repositories/business-settings-repository.js';

// Sin fila, todo apagado. La fila la crea el primer guardado.
const DEFAULTS = Object.freeze({ lowStockThreshold: 0, suggestedMarkup: 0 });

export async function get(businessId) {
  return (await businessSettingsRepository.findByBusiness(businessId)) ?? { ...DEFAULTS };
}

export async function save(businessId, settings) {
  await businessSettingsRepository.upsert(businessId, settings);
  return settings;
}
