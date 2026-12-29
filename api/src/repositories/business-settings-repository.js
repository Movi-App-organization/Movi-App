import { pool } from '../config/db.js';

export async function findByBusiness(businessId, conn = pool) {
  const [rows] = await conn.query(
    'SELECT low_stock_threshold, suggested_markup FROM business_settings WHERE business_id = ? LIMIT 1',
    [businessId],
  );
  const row = rows[0];
  return row ? { lowStockThreshold: row.low_stock_threshold, suggestedMarkup: row.suggested_markup } : null;
}

export async function upsert(businessId, { lowStockThreshold, suggestedMarkup }, conn = pool) {
  await conn.query(
    `INSERT INTO business_settings (business_id, low_stock_threshold, suggested_markup) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE low_stock_threshold = VALUES(low_stock_threshold), suggested_markup = VALUES(suggested_markup)`,
    [businessId, lowStockThreshold, suggestedMarkup],
  );
}
