import readline from 'readline';
import { ROLES } from '../src/constants/enums.js';
import { hashPassword } from '../src/services/auth.service.js';
import * as businessesRepository from '../src/repositories/businesses.repository.js';
import * as usersRepository from '../src/repositories/users.repository.js';
import { withTransaction, closePool } from '../src/config/db.js';

function parseArgs(argv) {
  const args = { sql: false, resetPassword: false };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;

    const key = token.slice(2);
    if (key === 'sql' || key === 'reset-password') {
      args[key === 'sql' ? 'sql' : 'resetPassword'] = true;
      continue;
    }

    const value = argv[i + 1];
    args[key] = value;
    i += 1;
  }

  return args;
}

let nonTtyInterface = null;
let nonTtyIterator = null;

function getNonTtyLine() {
  // Un solo iterador asíncrono compartido: así ninguna línea ya emitida por
  // readline se pierde mientras el código todavía no la pidió.
  if (!nonTtyIterator) {
    nonTtyInterface = readline.createInterface({ input: process.stdin });
    nonTtyIterator = nonTtyInterface[Symbol.asyncIterator]();
  }
  return nonTtyIterator.next().then((result) => result.value ?? '');
}

function promptHidden(query) {
  return new Promise((resolve) => {
    process.stdout.write(query);
    const stdin = process.stdin;

    if (!stdin.isTTY) {
      // Sin terminal interactiva (CI, pipe): no se puede ocultar, se lee tal cual.
      getNonTtyLine().then(resolve);
      return;
    }

    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');

    let input = '';

    const onData = (char) => {
      if (char === '\n' || char === '\r' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(input);
        return;
      }

      if (char === '\u0003') {
        process.stdout.write('\n');
        process.exit(1);
      }

      if (char === '\u007f' || char === '\b') {
        input = input.slice(0, -1);
        return;
      }

      input += char;
    };

    stdin.on('data', onData);
  });
}

async function resolvePassword(args) {
  if (args.password) {
    if (args.password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres');
    }
    return args.password;
  }

  const first = await promptHidden('Contraseña: ');
  if (first.length < 8) {
    throw new Error('La contraseña debe tener al menos 8 caracteres');
  }

  const second = await promptHidden('Confirmá la contraseña: ');
  if (first !== second) {
    throw new Error('Las contraseñas no coinciden');
  }

  return first;
}

function printUsage() {
  console.log(
    'Uso: node scripts/create-user.js --business-slug <slug> --business-name "<nombre>" ' +
      '--email <email> --name "<nombre>" --role <admin|seller> [--password <pass>] ' +
      '[--sql] [--reset-password]',
  );
}

function assertValidRole(role) {
  if (!Object.values(ROLES).includes(role)) {
    throw new Error(`--role debe ser uno de: ${Object.values(ROLES).join(', ')}`);
  }
}

function printSqlStatements({ businessSlug, businessName, email, name, role, passwordHash }) {
  const esc = (value) => value.replace(/'/g, "''");

  console.log('-- Ejecutar en orden en phpMyAdmin (o cliente MySQL):\n');

  console.log(
    `INSERT INTO businesses (slug, name) VALUES ('${esc(businessSlug)}', '${esc(businessName)}')\n` +
      `  ON DUPLICATE KEY UPDATE name = VALUES(name);\n`,
  );

  console.log(
    `INSERT INTO users (email, password_hash, name) VALUES ('${esc(email)}', '${esc(passwordHash)}', '${esc(name)}')\n` +
      `  ON DUPLICATE KEY UPDATE name = VALUES(name); -- agregá password_hash = VALUES(password_hash) si querés resetearla\n`,
  );

  console.log(
    `INSERT INTO user_businesses (user_id, business_id, role)\n` +
      `  SELECT u.id, b.id, '${esc(role)}'\n` +
      `  FROM users u, businesses b\n` +
      `  WHERE u.email = '${esc(email)}' AND b.slug = '${esc(businessSlug)}'\n` +
      `  ON DUPLICATE KEY UPDATE role = VALUES(role);\n`,
  );
}

async function createOrUpdate({ businessSlug, businessName, email, name, role, password, resetPassword }) {
  return withTransaction(async (conn) => {
    let business = await businessesRepository.findBySlug(businessSlug, conn);
    if (!business) {
      const businessId = await businessesRepository.create({ slug: businessSlug, name: businessName }, conn);
      business = { id: businessId, slug: businessSlug, name: businessName };
    }

    let user = await usersRepository.findByEmail(email, conn);
    if (!user) {
      const passwordHash = await hashPassword(password);
      const userId = await usersRepository.create({ email, passwordHash, name }, conn);
      user = { id: userId, email, name };
    } else if (resetPassword) {
      const passwordHash = await hashPassword(password);
      await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, user.id]);
    }

    await usersRepository.addMembership(user.id, business.id, role, conn);

    return { business, user };
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const businessSlug = args['business-slug'];
  const businessName = args['business-name'];
  const email = args.email?.trim().toLowerCase();
  const name = args.name;
  const role = args.role;

  if (!businessSlug || !businessName || !email || !name || !role) {
    printUsage();
    process.exit(1);
  }

  assertValidRole(role);

  if (args.sql) {
    const password = await resolvePassword(args);
    const passwordHash = await hashPassword(password);
    printSqlStatements({ businessSlug, businessName, email, name, role, passwordHash });
    return;
  }

  const password = await resolvePassword(args);
  const { business, user } = await createOrUpdate({
    businessSlug,
    businessName,
    email,
    name,
    role,
    password,
    resetPassword: args.resetPassword,
  });

  console.log(`Negocio: ${business.slug} (id ${business.id})`);
  console.log(`Usuario: ${user.email} (id ${user.id}), rol ${role}`);
}

main()
  .catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    nonTtyInterface?.close();
    if (!process.argv.includes('--sql')) {
      await closePool();
    }
  });
