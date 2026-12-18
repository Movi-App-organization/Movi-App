#!/usr/bin/env bash
# Prepara la base de pruebas en MariaDB, el motor de producción (referencia de todas las fases).
#
#   scripts/mariadb-test-setup.sh        # arranca el servidor si hace falta y recrea la base
#   MARIADB_HOME=/ruta npm run test:mariadb
#
# - MariaDB corre desde un tarball en $MARIADB_HOME (por defecto ~/mariadb-test), en 127.0.0.1:3307,
#   sin tocar el MySQL del sistema (3306). Estructura: $MARIADB_HOME/server (binarios) y /data.
# - Crea la base movi_maria_test (termina en _test) con sql/schema.sql y un usuario propio.
# - Escribe api/.env.test.mariadb (ignorado por git) con host, puerto, usuario y contraseña. Se
#   superpone a .env.test: el resto (JWT_SECRET, CORS) sale de ahí.
set -euo pipefail

HOME_DIR="${MARIADB_HOME:-$HOME/mariadb-test}"
PORT="${MARIADB_PORT:-3307}"
DB_NAME="movi_maria_test"
DB_USER="movi_maria"
API_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$API_DIR/.env.test.mariadb"
SOCKET="$HOME_DIR/mariadb.sock"
CLIENT="$HOME_DIR/server/bin/mariadb"

if [[ ! -x "$HOME_DIR/server/bin/mariadbd" ]]; then
  echo "No encuentro MariaDB en $HOME_DIR/server. Instalación (una vez, sin sudo ni Docker):" >&2
  echo "  bajar mariadb-12.3.4-linux-systemd-x86_64.tar.gz de https://archive.mariadb.org/mariadb-12.3.4/bintar-linux-systemd-x86_64/" >&2
  echo "  mkdir -p $HOME_DIR/server $HOME_DIR/data && tar -xzf <archivo> -C $HOME_DIR/server --strip-components=1" >&2
  echo "  (cd $HOME_DIR/server && ./scripts/mariadb-install-db --no-defaults --basedir=\$PWD --datadir=$HOME_DIR/data --auth-root-authentication-method=normal)" >&2
  exit 1
fi

if ! "$CLIENT" --no-defaults -uroot -S "$SOCKET" -e 'select 1' >/dev/null 2>&1; then
  echo "Arrancando MariaDB en 127.0.0.1:$PORT ..."
  nohup "$HOME_DIR/server/bin/mariadbd" --no-defaults --basedir="$HOME_DIR/server" --datadir="$HOME_DIR/data" \
    --port="$PORT" --bind-address=127.0.0.1 --socket="$SOCKET" --pid-file="$HOME_DIR/mariadb.pid" \
    --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci > "$HOME_DIR/mariadb.log" 2>&1 &
  for _ in $(seq 1 30); do
    "$CLIENT" --no-defaults -uroot -S "$SOCKET" -e 'select 1' >/dev/null 2>&1 && break
    sleep 1
  done
fi

# Contraseña: la del archivo si ya existe; si no, una nueva.
if [[ -f "$ENV_FILE" ]] && grep -q '^DB_PASSWORD=' "$ENV_FILE"; then
  PASSWORD="$(grep '^DB_PASSWORD=' "$ENV_FILE" | cut -d= -f2-)"
else
  PASSWORD="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)"
fi

"$CLIENT" --no-defaults -uroot -S "$SOCKET" <<SQL
DROP DATABASE IF EXISTS \`$DB_NAME\`;
CREATE DATABASE \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$PASSWORD';
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$PASSWORD';
ALTER USER '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$PASSWORD';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$PASSWORD';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'127.0.0.1';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
SQL
"$CLIENT" --no-defaults -uroot -S "$SOCKET" "$DB_NAME" < "$API_DIR/../sql/schema.sql"

umask 077
cat > "$ENV_FILE" <<ENV
DB_HOST=127.0.0.1
DB_PORT=$PORT
DB_USER=$DB_USER
DB_PASSWORD=$PASSWORD
DB_NAME=$DB_NAME
ENV
echo "Listo: $("$CLIENT" --no-defaults -uroot -S "$SOCKET" -N -e 'select version()') en 127.0.0.1:$PORT, base $DB_NAME."
