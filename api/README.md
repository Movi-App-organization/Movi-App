# Movi API

API REST multinegocio (multi-tenant) de gestión de stock y ventas de Movi App. Cada negocio se
aísla dentro de una única base MySQL mediante `business_id`. Basada en movimientos: todo cambio de
stock o de productos queda registrado como un movimiento con fecha, hora y usuario.

## Requisitos

- Node.js >= 24
- MySQL 8

## Instalación

```powershell
npm install
```

## Configuración

Copiá `.env.example` a `.env` y completá los valores:

```powershell
Copy-Item .env.example .env
```

Variables principales: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`
(mínimo 32 caracteres), `CORS_ORIGINS` (orígenes separados por coma). Ver `.env.example` para la
lista completa.

## Levantar en desarrollo

```powershell
npm run dev
```

El servidor escucha en `PORT` (default 3000) y expone las rutas bajo `/api/v1`. Si la base de
datos no está disponible, el servidor sigue arriba y lo loguea en consola.

## Probar los endpoints de health

```powershell
curl http://localhost:3000/api/v1/health
```

```powershell
curl http://localhost:3000/api/v1/health/db
```

## Probar el login

```powershell
curl -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" -d '{\"email\":\"a@b.com\",\"password\":\"la-contraseña\",\"businessSlug\":\"verda\"}'
```

```powershell
curl http://localhost:3000/api/v1/auth/me -H "Authorization: Bearer <token>"
```

## Catálogo (categorías y atributos)

Todos los endpoints requieren `Authorization: Bearer <token>`. Lectura: `admin` y `seller`.
Escritura (`POST`/`PATCH`): solo `admin`. Sin `DELETE` en esta etapa.

- `GET /api/v1/categories` / `GET /api/v1/categories/:id`
- `POST /api/v1/categories` `{ "name": "Remeras" }`
- `PATCH /api/v1/categories/:id` `{ "name": "Remeras y buzos" }`
- `GET /api/v1/attributes` / `GET /api/v1/attributes/:id` → con `values` anidados
- `POST /api/v1/attributes` `{ "name": "Talle", "values": ["S", "M", "L"] }`
- `PATCH /api/v1/attributes/:id` `{ "name": "Talle" }`
- `POST /api/v1/attributes/:id/values` `{ "value": "XL" }`
- `PATCH /api/v1/attribute-values/:id` `{ "value": "XL" }`

## Productos y variantes

Crear producto: `admin` y `seller`. Editar: solo `admin`. Leer: ambos. Sin `DELETE` (se
desactiva con `active: false`).

- `GET /api/v1/products?q=&categoryId=&active=&page=1&limit=20` → `{ items, page, limit, total }`
- `GET /api/v1/products/:id` → producto + categoría + variantes con sus valores
- `GET /api/v1/variants/by-code/:code` → variante + producto
- `POST /api/v1/products`
  ```json
  { "name": "Remera básica", "categoryId": 1, "variants": [
    { "valueIds": [1, 3], "price": "9999.99", "initialStock": 10 }
  ] }
  ```
- `PATCH /api/v1/products/:id` (`reason` obligatorio, 3–255 caracteres)
  ```json
  { "reason": "Ajuste de precio y stock", "name": "Remera básica V2",
    "variants": { "update": [{ "id": 1, "price": "10999.99", "stockAdjustment": 5 }] } }
  ```

```powershell
curl http://localhost:3000/api/v1/products -H "Authorization: Bearer <token>"
```

```powershell
curl http://localhost:3000/api/v1/categories -H "Authorization: Bearer <token>"
```

## Movimientos (ingreso, egreso, historial)

Ingreso: `admin` y `seller`. Egreso: solo `admin`. Historial y detalle: ambos.

- `POST /api/v1/movements/stock-in` `{ "reason": "Compra a proveedor", "items": [{ "variantId": 1, "quantity": 10, "unitCost": "500.00" }] }`
- `POST /api/v1/movements/stock-out` `{ "reason": "Rotura", "items": [{ "variantId": 1, "quantity": 2 }] }`
- `GET /api/v1/movements?type=&status=active&from=&to=&userId=&variantId=&page=1&limit=20`
- `GET /api/v1/movements/:id` → detalle completo con `items` y sus `values`

`from`/`to` son fechas `YYYY-MM-DD` interpretadas como días completos en la zona del negocio
(`-03:00`, fija). La base siempre guarda en UTC.

```powershell
curl -X POST http://localhost:3000/api/v1/movements/stock-in -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{\"items\":[{\"variantId\":1,\"quantity\":10}]}'
```

## Crear el primer usuario

`scripts/create-user.js` crea (o actualiza) un negocio, un usuario y su membresía. Pide la
contraseña por consola si no se pasa `--password` (no se muestra en pantalla ni se loguea nunca).

Modo normal (se conecta a la base definida en `.env`):

```powershell
node scripts/create-user.js --business-slug verda --business-name "Verda Clothing" --email a@b.com --name "Nombre" --role admin
```

Agregá `--reset-password` para cambiar la contraseña de un usuario que ya existe.

Modo `--sql` (no se conecta a la base; imprime los `INSERT` para pegar en phpMyAdmin cuando no
hay acceso remoto a MySQL):

```powershell
node scripts/create-user.js --business-slug verda --business-name "Verda Clothing" --email a@b.com --name "Nombre" --role admin --sql
```

## Deploy en Hostinger

Configuración de la app Node.js en el panel de Hostinger:

- **Directorio raíz**: `api`
- **Entry file**: `src/server.js`
- **Build command**: vacío (no hay paso de build)
- **Node.js version**: 24.x
- **Variables de entorno**: se cargan desde el panel de Hostinger, nunca desde un archivo `.env`
  subido al servidor. Cargar estas (mismas claves que `.env.example`, sin `PORT` porque lo asigna
  Hostinger):

  ```
  NODE_ENV=production
  DB_HOST=
  DB_PORT=3306
  DB_USER=
  DB_PASSWORD=
  DB_NAME=
  DB_CONNECTION_LIMIT=5
  JWT_SECRET=
  JWT_EXPIRES_IN=8h
  CORS_ORIGINS=
  ```

  No cargar `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` en Hostinger: es solo para desarrollo local con
  MySQL 8 sin TLS.

La PWA (deploy separado) no forma parte de este paquete.

## Documentación

Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para las capas, reglas obligatorias y el plan de
archivos de los próximos módulos.
