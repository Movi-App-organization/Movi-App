import { pool } from '../config/db.js';

export async function findPendingBusinesses(kind, logDate, conn = pool) {
  const [rows] = await conn.query(
    `SELECT b.id, b.name FROM businesses b
     WHERE NOT EXISTS (SELECT 1 FROM push_log l WHERE l.business_id = b.id AND l.kind = ? AND l.log_date = ?)
     ORDER BY b.id`,
    [kind, logDate],
  );
  return rows;
}

// false si otra corrida ya tomó ese día (clave única).
export async function claim(businessId, kind, logDate, conn = pool) {
  try {
    await conn.query('INSERT INTO push_log (business_id, kind, log_date) VALUES (?, ?, ?)', [businessId, kind, logDate]);
    return true;
  } catch (error) {
    if (error.errno === 1062) return false;
    throw error;
  }
}

export async function setSentCount(businessId, kind, logDate, sentCount, conn = pool) {
  await conn.query('UPDATE push_log SET sent_count = ? WHERE business_id = ? AND kind = ? AND log_date = ?', [
    sentCount,
    businessId,
    kind,
    logDate,
  ]);
}

export async function release(businessId, kind, logDate, conn = pool) {
  await conn.query('DELETE FROM push_log WHERE business_id = ? AND kind = ? AND log_date = ?', [businessId, kind, logDate]);
}
