import mysql from 'mysql2/promise';
import { env } from './env.js';
import { AppError } from '../utils/AppError.js';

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

const LOCK_TIMEOUT_SECONDS = 5;

const isDeadlock = (error) => error?.errno === 1213;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Estado propio de cada transacción en curso, para lo que tiene que correr solo si se confirma.
const transactionStates = new WeakMap(); // conn -> Map(key -> { state, run })
const afterCommitTasks = new Set();

// Devuelve el estado de `key` en la transacción de `conn` (lo crea con `create` la primera vez).
// Si la transacción hace commit, se llama `run(state)` sin esperarla. Si no, se descarta.
// Fuera de withTransaction devuelve null.
export function transactionState(conn, key, create, run) {
  const hooks = transactionStates.get(conn);
  if (!hooks) return null;
  if (!hooks.has(key)) hooks.set(key, { state: create(), run });
  return hooks.get(key).state;
}

function runAfterCommit(hooks) {
  for (const { state, run } of hooks.values()) {
    const task = Promise.resolve()
      .then(() => run(state))
      .catch((error) => console.error('Falló una tarea posterior al commit:', error.message))
      .finally(() => afterCommitTasks.delete(task));
    afterCommitTasks.add(task);
  }
}

export async function afterCommitSettled() {
  await Promise.all(afterCommitTasks);
}

async function runTransaction(fn, readCommitted, lock) {
  const conn = await pool.getConnection();
  const hooks = new Map();
  let locked = false;
  let committed = false;
  try {
    // Antes del SET TRANSACTION: si no, este SELECT se llevaría el aislamiento pedido.
    if (lock) {
      const [[row]] = await conn.query('SELECT GET_LOCK(?, ?) AS ok', [lock, LOCK_TIMEOUT_SECONDS]);
      locked = Number(row.ok) === 1;
      if (!locked) throw AppError.conflict('Hay otra operación igual en curso, reintentá', 'LOCK_CONFLICT');
    }
    // Sin SESSION, vale solo para la transacción que empieza a continuación.
    if (readCommitted) await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();
    transactionStates.set(conn, hooks);
    const result = await fn(conn);
    await conn.commit();
    committed = true;
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // Si el rollback falla, el error que importa es el original.
    }
    throw error;
  } finally {
    transactionStates.delete(conn);
    await releaseConnection(conn, locked ? lock : null);
    if (committed) runAfterCommit(hooks);
  }
}

// El candado es de la conexión: hay que soltarlo antes de devolverla al pool. Si no se puede, se
// descarta la conexión, y la base lo libera al cerrarla.
async function releaseConnection(conn, lock) {
  try {
    if (lock) await conn.query('SELECT RELEASE_LOCK(?)', [lock]);
    conn.release();
  } catch {
    conn.destroy();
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
// `lock` es un candado con nombre (GET_LOCK) en la misma conexión, para serializar operaciones que no
// tienen una fila que bloquear; si no se consigue a tiempo, 409 LOCK_CONFLICT.
export async function withTransaction(fn, { readCommitted = true, lock } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await runTransaction(fn, readCommitted, lock);
    } catch (error) {
      if (!isDeadlock(error) || attempt >= DEADLOCK_MAX_ATTEMPTS) throw error;
      const span = DEADLOCK_MAX_DELAY_MS - DEADLOCK_MIN_DELAY_MS;
      await sleep(DEADLOCK_MIN_DELAY_MS + Math.floor(Math.random() * (span + 1)));
    }
  }
}

export async function closePool() {
  await afterCommitSettled();
  await pool.end();
}
