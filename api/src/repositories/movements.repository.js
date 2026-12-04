export async function create({ businessId, userId, type, reason, details }, conn) {
  const [result] = await conn.query(
    'INSERT INTO movements (business_id, user_id, type, reason, details) VALUES (?, ?, ?, ?, ?)',
    [businessId, userId, type, reason ?? null, details ? JSON.stringify(details) : null],
  );
  return result.insertId;
}

export async function createItems(businessId, movementId, items, conn) {
  if (items.length === 0) return;

  const rows = items.map((item) => [businessId, movementId, item.variantId, item.quantity, item.unitPrice ?? null]);
  const placeholders = rows.map(() => '(?, ?, ?, ?, ?)').join(', ');
  const params = rows.flat();

  await conn.query(
    `INSERT INTO movement_items (business_id, movement_id, variant_id, quantity, unit_price) VALUES ${placeholders}`,
    params,
  );
}
