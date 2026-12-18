import mysql from 'mysql2/promise';
import { env } from './env.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

if (env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL && !LOCAL_HOSTS.has(env.DB_HOST)) {
  console.warn(
    `DB_ALLOW_PUBLIC_KEY_RETRIEVAL está en true pero DB_HOST ('${env.DB_HOST}') no es localhost. ` +
      'Esta opción solo debería usarse en desarrollo local sin TLS.',
  );
}

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  waitForConnections: true,
  timezone: 'Z',
  charset: 'utf8mb4',
  decimalNumbers: false,
  namedPlaceholders: false,
  enableKeepAlive: true,
  allowPublicKeyRetrieval: env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL,
});

// @@session.time_zone depende del SO del servidor MySQL (por defecto 'SYSTEM'), no de la opción
// `timezone` de mysql2 (que solo afecta cómo el driver convierte Date<->string). Sin esto,
// CURRENT_TIMESTAMP/NOW() de cada conexión nueva guardaría en hora local del servidor en vez de UTC.
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function ping() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SELECT 1');
  } finally {
    conn.release();
  }
}

const DEADLOCK_MAX_ATTEMPTS = 3;
const DEADLOCK_MIN_DELAY_MS = 10;
const DEADLOCK_MAX_DELAY_MS = 50;

const isDeadlock = (error) => error?.errno === 1213;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runTransaction(fn, readCommitted) {
  const conn = await pool.getConnection();
  try {
    // Sin SESSION, vale solo para la transacción que empieza a continuación.
    if (readCommitted) await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // Si el rollback falla, el error que importa es el original.
    }
    throw error;
  } finally {
    conn.release();
  }
}

// Ejecuta `fn(conn)` en una transacción. Solo ante un deadlock de MySQL reintenta, hasta
// DEADLOCK_MAX_ATTEMPTS intentos en total, con una espera corta y aleatoria. Cada intento usa una
// conexión nueva y termina con rollback antes del siguiente, así que `fn` se puede volver a correr
// entera: NO tiene que guardar estado fuera de ella (variables externas, objetos recibidos mutados).
// Ningún otro error se reintenta (stock insuficiente, validaciones, lock wait timeout, etc.).
// Aislamiento READ COMMITTED por defecto, en MySQL y en MariaDB. Con REPEATABLE READ, MariaDB (>= 11.6.2,
// innodb_snapshot_isolation=ON) responde error 1020 a un FOR UPDATE sobre una fila que cambió después del
// snapshot; MySQL simplemente lee lo último. Todas las transacciones toman sus bloqueos en orden y leen
// precio/stock con bloqueo, así que no dependen del snapshot. `readCommitted: false` queda para quien lo pida.
export async function withTransaction(fn, { readCommitted = true } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await runTransaction(fn, readCommitted);
    } catch (error) {
      if (!isDeadlock(error) || attempt >= DEADLOCK_MAX_ATTEMPTS) throw error;
      const span = DEADLOCK_MAX_DELAY_MS - DEADLOCK_MIN_DELAY_MS;
      await sleep(DEADLOCK_MIN_DELAY_MS + Math.floor(Math.random() * (span + 1)));
    }
  }
}

export async function closePool() {
  await pool.end();
}
