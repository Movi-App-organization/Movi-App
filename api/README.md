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

Crear y editar productos: solo `admin`. Leer: ambos. Los costos solo los recibe el `admin`. Sin `DELETE` (se
desactiva con `active: false`).

- `GET /api/v1/products?q=&categoryId=&active=&stock=&page=1&limit=20` → `{ items, page, limit, total }`
  `stock=out`: productos con alguna variante activa en 0. `stock=low` (`admin` y `seller`): productos
  **activos** con alguna variante activa en falta (la regla de `stockShortage`, ver
  [Inicio](#inicio-dashboard)), y suma `shortageCount`. Ojo: `total` cuenta **productos** y
  `shortageCount` cuenta **variantes** de todo lo filtrado, no solo de la página. Cada producto trae
  además `shortageVariants: [{ variantId, label, stock }]`, solo las variantes en falta, la de menor
  stock primero; sumadas entre todas las páginas dan `shortageCount`.
- `GET /api/v1/products/:id` → producto + categoría + variantes con sus valores
- `GET /api/v1/variants?q=` y `GET /api/v1/variants/by-code/:code` → variantes; para el `admin`
  incluyen `purchaseCost`: el costo de la última compra activa sin adicionales (si nunca se compró,
  el `cost`).
- `POST /api/v1/products`
  ```json
  { "name": "Remera básica", "categoryId": 1, "variants": [
    { "valueIds": [1, 3], "price": 10000, "cost": 6000 }
  ] }
  ```
  `price` y `cost` son obligatorios, en pesos enteros; `cost` puede ser 0. El producto nace con
  stock 0 (`initialStock` da `400`): el stock se carga con una compra de productos.
- `PATCH /api/v1/products/:id` (`reason` obligatorio, 3–255 caracteres)
  ```json
  { "reason": "Ajuste de precio, costo y stock", "name": "Remera básica V2",
    "variants": { "update": [{ "id": 1, "price": 11000, "cost": 6500, "stockAdjustment": 5 }] } }
  ```
  Las variantes nuevas (`variants.add`) llevan `price` y `cost`, sin stock.

```powershell
curl http://localhost:3000/api/v1/products -H "Authorization: Bearer <token>"
```

```powershell
curl http://localhost:3000/api/v1/categories -H "Authorization: Bearer <token>"
```

## Movimientos (compra de productos, egreso, historial, anulación y papelera)

Compra de productos (`stock_in`) y egreso: solo `admin`. Historial y detalle: ambos (el vendedor, sin costos).

- `POST /api/v1/movements/stock-in` — compra de productos:
  ```json
  { "reason": "Compra a proveedor",
    "items": [{ "variantId": 1, "quantity": 3, "unitCost": 10000, "price": 20000 }],
    "supplierName": "Textil Sur", "payment": { "method": "transfer", "amount": 20000 },
    "extraCosts": [{ "concept": "Envío", "amount": 10000, "payment": { "method": "cash", "amount": 10000 } },
                   { "concept": "Embalaje", "amount": 12000 }] }
  ```
  `unitCost` (costo de compra) es obligatorio y `price` (precio de venta nuevo) opcional, ambos en
  pesos enteros. `extraCosts` es opcional: hasta 20, con `concept` (1–100 caracteres) y `amount`
  (pesos enteros, mayor a 0).
  - Adicional por unidad = suma de los adicionales ÷ unidades de la compra, redondeado una sola vez
    al múltiplo de $50 más cercano (un empate sube). En el ejemplo: 22.000 ÷ 3 → 7.350.
  - Costo final = costo de compra + adicional por unidad (17.350). Es el costo que queda en la
    variante, para todo su stock; no se promedia ni se acumulan adicionales entre compras.
  - Los montos de los adicionales se guardan sin redondear.
  - `supplierName` (1–100) y los `payment` son opcionales: un pago inicial de la mercadería y uno por
    adicional, con `method` y `amount` (pesos enteros, mayor a 0 y hasta el monto del concepto).
- `POST /api/v1/purchases/:id/payments` `{ "method": "cash", "amount": 5000, "extraCostId": 12 }`
  (solo `admin`; `:id` es el del movimiento; sin `extraCostId` o con `null` paga la mercadería)
  → `201` con el bloque `purchase`.
- `POST /api/v1/purchases/:id/payments/:paymentId/void` `{ "reason": "Cargado por error" }`
  (solo `admin`, motivo 3–255) → `200` con el bloque `purchase`.
- Bloque `purchase` (solo `admin`): `{ id, ref, supplierName, total, paidAmount, balance,
  paymentStatus, concepts: [{ extraCostId, concept, amount, paidAmount, balance, paymentStatus,
  payments: [{ id, method, amount, user, createdAt, status }] }] }`. El concepto con
  `extraCostId: null` es la mercadería. Los montos son los reales, sin el ajuste a $50. Una compra
  anterior a los pagos devuelve `purchase: null`.
- `POST /api/v1/movements/stock-out` `{ "reason": "Rotura", "items": [{ "variantId": 1, "quantity": 2 }] }`
- `GET /api/v1/movements?type=&status=active&from=&to=&userId=&variantId=&page=1&limit=20`
  Cada compra trae `purchase: { supplierName, total, balance, paymentStatus }` (solo `admin`).
  `type=purchase_unpaid` (solo `admin`, `403` para el vendedor): compras activas con algo sin pagar.
  Además acepta los filtros de las listas de Inicio (`collected`, `purchasePaid` y `excludeExchange`,
  ver [Inicio](#inicio-dashboard)).
- `GET /api/v1/movements/:id` → detalle completo con `items` y sus `values`. En una compra suma, solo
  para el `admin`: en cada línea `finalCost` y `finalSubtotal`; y `extraCosts`, `extraTotal`,
  `extraPerUnit` y `purchaseTotal` (mercadería más adicionales reales; `totalCost` es solo la
  mercadería). La referencia es `C-0058`; la búsqueda también acepta las viejas `I-0058`.
- `POST /api/v1/movements/:id/void` `{ "reason": "Cargado por error" }` (solo `admin`; motivo
  obligatorio, 3–255 caracteres)
- `POST /api/v1/movements/:id/restore` `{ "reason": "..." }` (solo `admin`; body opcional)
- `GET /api/v1/movements/trash?type=&from=&to=&userId=&variantId=&page=1&limit=20` (solo `admin`)
  → movimientos anulados, con `voided: { at, by, reason }`

Anular revierte el efecto del movimiento y recuperar lo vuelve a aplicar. En una venta, anular
también anula sus cobros activos y recuperar reactiva esos mismos cobros. En una compra o una
edición, costo y precio los define el último movimiento activo que los fijó (una compra fija siempre
los dos, aunque no cambien; una edición, solo lo que cambió). Si hay uno posterior no se tocan y llegan
en `notReverted` (con `partial: true`); si no, anular vuelve al anterior activo, o al del alta si no
queda ninguno. El detalle incluye
`audit`, con quién anuló o recuperó, cuándo y por qué. Errores `409`:

| Código | Cuándo |
|---|---|
| `ALREADY_VOIDED` / `NOT_VOIDED` | Anular algo ya anulado / recuperar algo activo |
| `VOID_NOT_SUPPORTED` | Reservado: hoy todos los tipos se pueden anular |
| `SALE_HAS_RETURNS` | Anular una venta con devoluciones activas |
| `EXCHANGE_SALE` | Anular o recuperar directamente la venta generada por un cambio |
| `INSUFFICIENT_STOCK` | Alguna variante quedaría con stock negativo |
| `PRODUCT_IN_USE` | Anular la creación de un producto con otros movimientos activos |
| `PRODUCT_VOIDED` | Recuperar algo de un producto cuya creación está anulada |
| `NOT_LATEST_EDIT` | La edición no es la última activa del producto |
| `LOCK_CONFLICT` | Chocó con otra operación en curso: reintentar |

`from`/`to` son fechas `YYYY-MM-DD` interpretadas como días completos en la zona del negocio
(`-03:00`, fija). La base siempre guarda en UTC.

```powershell
curl -X POST http://localhost:3000/api/v1/movements/stock-in -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{\"items\":[{\"variantId\":1,\"quantity\":10,\"unitCost\":500}]}'
```

## Configuración del negocio

Solo `admin` (`seller`: 403). Cada negocio tiene dos valores, enteros de 0 a 999; `0` = apagado.

- `GET /api/v1/business-settings` → `{ "lowStockThreshold": 0, "suggestedMarkup": 0 }` (ceros si nunca se guardó)
- `PUT /api/v1/business-settings` `{ "lowStockThreshold": 3, "suggestedMarkup": 60 }` → lo guardado.
  Los dos campos son obligatorios y numéricos; un campo de más, texto, decimales o un valor fuera de
  rango responden `400 VALIDATION_ERROR`.

El umbral define el stock bajo de `GET /api/v1/dashboard` (`admin` y `seller`): `lowStockCount` y
`lowStock` (hasta 5 variantes `{ variantId, productId, productName, label, stock }`). El precio
sugerido lo calcula el front: la API solo guarda el porcentaje.

## Inicio (dashboard)

`admin` y `seller`.

### `GET /api/v1/dashboard?period=today|week|month|quarter|year`

`period` es opcional (default `today`). Cualquier otro valor, incluido vacío, responde
`400 VALIDATION_ERROR` en los dos roles. La ventana son días calendario de Mendoza (`-03:00`)
contando hoy, desde las 00:00 del primer día:

| `period` | `today` | `week` | `month` | `quarter` | `year` |
|---|---|---|---|---|---|
| Días | 1 | 7 | 30 | 90 | 365 |

`week` es hoy y los 6 días anteriores, no las últimas 168 horas.

```json
{
  "soldToday": "100.00", "salesToday": 1, "pendingCount": 1, "pendingSales": [],
  "outOfStockCount": 1, "lowStockCount": 0, "lowStock": [], "recentMovements": [],
  "period": { "salesTotal": 2, "collected": "100.00", "costsPaid": "300.00" },
  "current": {
    "pendingCount": 1,
    "pendingSales": [{ "id": 12, "ref": "V-0012", "customerName": "Juana Pérez",
      "paymentStatus": "pending", "deliveryStatus": "delivered", "isBackorder": false,
      "pendingItems": [], "balance": "100.00", "createdAt": "2026-12-29T23:45:57.000Z" }],
    "purchaseDebt": { "total": "700.00", "count": 1 },
    "stockValue": "9000.00",
    "stockShortage": { "total": 1,
      "items": [{ "variantId": 5, "productId": 3, "productName": "Remera", "label": "M", "stock": 0 }] }
  }
}
```

- `period`: depende de `period`. `current`: la foto a hoy, sin importar el período.
- `salesTotal` es un entero; los montos son texto decimal. `collected` puede ser negativo.
- `current.pendingSales`: hasta 5, la más nueva primero. `current.stockShortage.items`: hasta 5, la de
  menor stock primero.
- Los campos fuera de `period` y `current` son los anteriores y se mantienen igual, también para el
  vendedor. `soldToday` y `salesToday` cuentan ventas **terminadas** hoy (no son `collected` ni
  `salesTotal`), `pendingSales` trae hasta 10 y `recentMovements` hasta 6.

**Vendedor:** siempre recibe hoy, pida el período que pida. `period` trae solo `salesTotal` y `current`
solo `pendingCount` y `pendingSales`. `collected`, `costsPaid`, `purchaseDebt`, `stockValue` y
`stockShortage` son solo del `admin`: no se calculan para el vendedor y además están en
`utils/hide-costs.js`.

### Reglas

- **Terminada:** venta activa, pagada por completo y entregada. **Pendiente:** venta activa a la que le
  falta alguna de las dos cosas.
- `salesTotal`: ventas activas creadas en el período, pendientes incluidas, sin las de reemplazo de un
  cambio.
- `collected`: cobros activos del período (por fecha de cobro) menos los reintegros de las
  devoluciones activas del período (por fecha de la devolución).
- `costsPaid`: pagos activos de compras, por fecha de pago.
- `purchaseDebt`: de las compras activas, mercadería + adicionales − pagado; `count` son las que deben
  algo. Los ingresos sin datos de pago (importados o anteriores a los pagos) no suman deuda ni pagos.
- `stockValue`: stock × costo actual de cada variante activa de un producto activo.
- `stockShortage`: variantes activas de productos activos con `stock = 0` o `stock <=` el umbral de
  [Configuración del negocio](#configuración-del-negocio). Con umbral 0 (o sin configurar) solo
  cuentan las de stock 0.

### Filtros de las listas (`GET /api/v1/movements`)

Se activan con `=1`; cualquier otro valor responde `400 VALIDATION_ERROR`. `from`/`to` son opcionales
(sin fechas, todo el historial).

| Filtro | Quién | Qué lista |
|---|---|---|
| `collected=1` | `admin` | Ventas activas con cobros activos en `from`/`to` (por fecha de **cobro**) y devoluciones activas con reintegro en esas fechas |
| `purchasePaid=1` | `admin` | Compras activas con pagos activos en `from`/`to` (por fecha de **pago**) |
| `excludeExchange=1` | `admin` y `seller` | Saca las ventas de reemplazo de un cambio |

- El vendedor recibe `403 FORBIDDEN` con `collected` o `purchasePaid`. Los dos juntos: `400`.
- Con `collected` o `purchasePaid`, cada fila suma `periodAmount` (lo que aporta al total: el
  reintegro es negativo) y la respuesta `periodTotal`, de **todo** lo filtrado y no solo de la página.
  Solo devuelven activos (`status=voided` viene vacío). Cada fila conserva la fecha del movimiento.
- `type`, `userId`, `q`, etc. se pueden combinar, pero achican `periodTotal`.
- La exportación CSV respeta los filtros. Con `collected` o `purchasePaid` agrega al final la columna
  `importe_periodo` (el `periodAmount`), solo en la primera fila de cada movimiento, para que la suma
  de la columna sea `periodTotal`. La papelera no los usa.

Para que el número de cada bloque coincida (mismas fechas que el período):

| Bloque | Lista | Qué comparar |
|---|---|---|
| `salesTotal` | `/movements?type=sale&status=active&excludeExchange=1&from=&to=` | `total` |
| `collected` | `/movements?collected=1&from=&to=` | `periodTotal` |
| `costsPaid` | `/movements?purchasePaid=1&from=&to=` | `periodTotal` |
| `purchaseDebt` | `/movements?type=purchase_unpaid` | `total` = `count` |
| `stockShortage` | `/products?stock=low` | `shortageCount` = `total` del bloque |

## Ventas y cobros

Vender, consultar, entregar y cobrar: `admin` y `seller`. Anular un cobro: solo `admin`.

- `POST /api/v1/sales`
  ```json
  { "items": [{ "variantId": 1, "quantity": 2, "discount": "1000.00" }], "discount": "500.00",
    "payments": [{ "method": "cash", "amount": "5000.00" }], "delivered": true,
    "customerName": "Juana Pérez", "customerPhone": "+54 9 11 5555-1234", "notes": "..." }
  ```
  `items`, `customerName` y `customerPhone` son obligatorios. `method`: `cash`, `debit`,
  `credit` o `transfer`. `delivered` es `true` por defecto. El precio lo pone la API.
- `GET /api/v1/sales?paymentStatus=&deliveryStatus=&from=&to=&q=&status=active&page=1&limit=20`
  (`q`: nombre, teléfono o número de venta)
- `GET /api/v1/sales/:id`
- `POST /api/v1/sales/:id/deliver`
- `POST /api/v1/sales/:id/payments` `{ "method": "transfer", "amount": "1500.00" }`
- `POST /api/v1/sales/:id/returns` (devolución o cambio; admin y seller):
  `{ "reason": "Talle equivocado", "items": [{ "variantId": 12, "quantity": 1, "damaged": false }], "resolution": "refund", "refundMethod": "cash" }`.
  Para un cambio: `"resolution": "exchange", "exchange": { "items": [{ "variantId": 15, "quantity": 1 }], "payments": [] }`.
- `GET /api/v1/returns/:id`

  Ejemplo de crédito: venta con A = 3 × $100 (descuento de línea $30 → línea $270) y B = 1 × $100,
  descuento global $37 → total $333. El crédito por unidad es lo que el cliente pagó: A = 270 × 333/370
  ÷ 3 = **$81.00**, B = 100 × 333/370 = **$90.00** (centavos enteros, redondeo hacia abajo). Devolver
  1 de A acredita $81.00; devolver 2 de A y B, $252.00. Anular y recuperar una devolución (solo admin) usa `POST /movements/:id/void` y `/restore`.
- `POST /api/v1/payments/:id/void` `{ "reason": "Cargado por error" }`

Los códigos de error están en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

Corren contra una base MySQL real y separada. Necesitan Node.js >= 24 y MySQL 8. Los comandos son
para Linux (Ubuntu).

1. Instalar MySQL (si no está) y Node 24 (por ejemplo con [nvm](https://github.com/nvm-sh/nvm):
   `nvm install 24`).

   ```bash
   sudo apt install mysql-server
   ```

2. Crear la base y el usuario de test:

   ```bash
   sudo mysql -e "CREATE DATABASE movi_db_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'movi_test'@'localhost' IDENTIFIED BY 'movi_test_local'; GRANT ALL PRIVILEGES ON movi_db_test.* TO 'movi_test'@'localhost';"
   ```

3. Cargar el esquema (desde la carpeta `api/`):

   ```bash
   sudo mysql movi_db_test < ../sql/schema.sql
   ```

4. Instalar dependencias y crear la configuración de test:

   ```bash
   npm ci
   ```

   ```bash
   cp .env.test.example .env.test
   ```

5. Correr:

   ```bash
   npm test
   ```

Cada test crea su propio negocio, así que se pueden correr varias veces sobre la misma base. Los
tests se niegan a arrancar si `DB_NAME` no termina en `_test`.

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
