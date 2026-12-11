import { pool } from '../config/db.js';

// Cantidad ya devuelta por variante (dañadas + sanas), solo devoluciones activas.
export async function returnedQuantitiesBySale(saleId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT mi.variant_id, SUM(mi.quantity) AS qty
     FROM movements m
     JOIN movement_items mi ON mi.business_id = m.business_id AND mi.movement_id = m.id
     WHERE m.business_id = ? AND m.type = 'return' AND m.status = 'active' AND m.movement_ref_id = ?
     GROUP BY mi.variant_id`,
    [businessId, saleId],
  );
  return new Map(rows.map((row) => [row.variant_id, Number(row.qty)]));
}

// Devoluciones (activas y anuladas) de una venta, de la más vieja a la más nueva.
export async function findBySale(saleId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT id, status, details, created_at
     FROM movements
     WHERE business_id = ? AND type = 'return' AND movement_ref_id = ?
     ORDER BY id`,
    [businessId, saleId],
  );
  return rows.map((row) => ({ id: row.id, status: row.status, details: row.details, createdAt: row.created_at }));
}

// Id de la venta original de una devolución, o null si el movimiento no es una devolución.
export async function findSaleId(returnId, businessId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT movement_ref_id FROM movements WHERE business_id = ? AND id = ? AND type = 'return' LIMIT 1`,
    [businessId, returnId],
  );
  return rows[0]?.movement_ref_id ?? null;
}
