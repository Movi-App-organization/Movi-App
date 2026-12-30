# Arquitectura de Movi API

Documento de referencia para las próximas etapas de desarrollo. Define las capas, las reglas
obligatorias, el plan de archivos por módulo y el flujo de autenticación.

## 1. Capas y responsabilidades

```
route → validate → controller → service → repository → MySQL
```

| Capa | Puede | No puede |
|---|---|---|
| **route** | Declarar el path HTTP, encadenar middlewares (`auth`, `requireRole`, `validate`, rate limiters) y apuntar al controller. | Contener lógica de negocio ni acceso a datos. |
| **validate** (middleware) | Parsear `body`/`params`/`query` con Zod y normalizar la entrada. | Acceder a la base ni aplicar reglas de negocio. |
| **controller** | Leer `req.user`, `req.validated`, llamar al service y devolver la respuesta HTTP (status + JSON). | Escribir SQL, manejar transacciones ni tomar decisiones de negocio. |
| **service** | Orquestar la lógica de negocio, abrir transacciones (`withTransaction`), llamar a uno o más repositories, lanzar `AppError`. | Conocer `req`/`res` ni escribir SQL directamente. |
| **repository** | Ejecutar queries parametrizadas contra MySQL y mapear filas (snake_case) a objetos de dominio (camelCase). | Contener lógica de negocio ni validaciones de reglas. |

El `controller` solo traduce HTTP ↔ service. Toda regla de negocio vive en `service`. Todo SQL
vive en `repository`.

## 2. Reglas obligatorias

- **`business_id` siempre sale de `req.user`** (cargado desde el JWT por el middleware `auth`).
  Nunca se acepta desde `body`, `params` o `query`.
- **Solo queries parametrizadas** (`?`). Nunca se concatena SQL con valores de entrada.
- **Los repositories reciben `conn = pool` como último parámetro**, para poder correr dentro de
  una transacción (`withTransaction`) o con el pool directamente en lecturas simples.
- **Toda operación que toca stock o genera movimientos corre dentro de `withTransaction`**,
  bloqueando las filas involucradas con `SELECT ... FOR UPDATE` antes de modificarlas.
- **`variants.stock` solo se modifica desde `stock-service.js`**. Ningún otro service escribe esa
  columna directamente.
- **`sales.paid_amount` es la suma de `sale_payments` activos.** Se recalcula dentro de la misma
  transacción que registra cada cobro o anulación de pago.
- **Los movimientos nunca se borran.** Se anulan cambiando su `status` a `'voided'`. Recuperar un
  movimiento anulado recalcula el stock afectado, no reinserta el movimiento original.
- **Los montos se manejan como `string` (DECIMAL) o centavos (enteros), nunca con `float`**, para
  no perder precisión.
- **Formato de error uniforme**: `{ error: { code, message, details? } }` en todas las respuestas
  de error (ver `middlewares/errorHandler.js`).
- **Convención de nombres**: código (identificadores, variables, funciones) en inglés; mensajes
  de usuario en español; JSON de la API en `camelCase`; columnas de la base en `snake_case`, con
  el mapeo entre ambos a cargo del repository correspondiente. Archivos de `src/` con sufijo de capa:
  `<recurso>-<capa>.js` (`sales-service.js`, `auth-controller.js`, `movements-routes.js`); los tests
  conservan `*.test.js` para que `node --test` los encuentre.
- **Un id que pertenece a otro negocio responde `404 NOT_FOUND`, nunca `403 FORBIDDEN`**: no se
  revela que el recurso existe en otro `business_id`. Por eso cada query de catálogo filtra por
  `business_id`, incluidos los `UPDATE` (`WHERE id = ? AND business_id = ?`).
- **Catálogo (categorías, atributos, valores): sin `DELETE` por ahora.** El borrado o archivado
  de estas entidades se define en una etapa posterior; mientras tanto solo existen `GET`, `POST`
  y `PATCH`.

## 3. Plan de archivos por módulo (futuro)

| Módulo | Route | Controller | Service | Repository | Validator |
|---|---|---|---|---|---|
| **business-settings** (configuración del negocio ✅) | `business-settings-routes.js` | `business-settings-controller.js` | `business-settings-service.js` | `business-settings-repository.js` | `business-settings-validator.js` |
| **auth** | `auth-routes.js` | `auth-controller.js` | `auth-service.js` | `users-repository.js`, `businesses-repository.js` | `auth-validator.js` |
| **categories** | `categories-routes.js` | `categories-controller.js` | `categories-service.js` | `categories-repository.js` | `catalog-validator.js` |
| **attributes** | `attributes-routes.js` (rutas `/attributes` y `/attribute-values`) | `attributes-controller.js` | `attributes-service.js` | `attributes-repository.js` | `catalog-validator.js` |
| **products** | `products-routes.js` (`/products`), `variants-routes.js` (`/variants/by-code/:code`) | `products-controller.js` | `products-service.js`, `stock-service.js` | `products-repository.js`, `variants-repository.js`, `movements-repository.js` | `products-validator.js` |
| **movements** (compra de productos, egreso, historial ✅; anular, recuperar y papelera ✅, también devoluciones ✅) | `movements-routes.js` | `movements-controller.js`, `voids-controller.js` | `movements-service.js`, `voids-service.js` | `movements-repository.js`, `variants-repository.js`, `products-repository.js`, `purchases-repository.js` | `movements-validator.js`, `voids-validator.js` |
| **purchases** (proveedor y pagos de la compra ✅) | `purchases-routes.js` (`/purchases/:id/payments`) | `purchases-controller.js` | `purchases-service.js` | `purchases-repository.js`, `purchase-payments-repository.js`, `movements-repository.js` | `purchases-validator.js` |
| **sales** (venta, entrega y anulación ✅) | `sales-routes.js` | `sales-controller.js` | `sales-service.js` | `sales-repository.js`, `movements-repository.js`, `variants-repository.js` | `sales-validator.js` |
| **returns** (devolución y cambio ✅; `POST /sales/:id/returns` vive en `sales-routes.js`) | `returns-routes.js` (`GET /returns/:id`) | `returns-controller.js` | `returns-service.js` | `returns-repository.js`, `movements-repository.js`, `sales-repository.js`, `variants-repository.js` | `returns-validator.js` |
| **payments** (cobro y anulación de cobro ✅) | `payments-routes.js` (`/payments/:id/void`; el alta es `POST /sales/:id/payments`, en `sales-routes.js`) | `payments-controller.js` | `payments-service.js` | `payments-repository.js` | `payments-validator.js` |

Transversales (no asociados a un módulo HTTP):

- `services/stock-service.js`: único punto de escritura de `variants.stock`.
- `utils/codeGenerator.js`: generación de códigos/SKUs.
- `utils/money.js`: utilidades para manejo de montos como string/centavos.
- `constants/enums.js`: enums compartidos (roles, status de movimiento, métodos de pago, etc.).
- `middlewares/rateLimit.js`: límites de tasa por endpoint sensible (login, creación masiva, etc.).
- `scripts/create-user.js`: script de línea de comandos para crear usuarios/negocios iniciales.

## 4. Roles y control de acceso

Existen dos roles: **`admin`** y **`seller`** (vendedor), definidos en `constants/enums.js`
(`ROLES.ADMIN`, `ROLES.SELLER`).

- El acceso a un negocio se valida mediante la tabla `user_businesses` (relación usuario ↔
  negocio ↔ rol dentro de ese negocio) junto con `users.active` (el usuario debe estar activo).
- El middleware `auth` carga `req.user = { id, businessId, role }`.
- El middleware `requireRole(...roles)` se usa en las rutas que requieren un rol específico (por
  ejemplo, operaciones administrativas solo para `admin`).
- Ningún endpoint de negocio debe asumir el rol o el `businessId` desde otro lugar que no sea
  `req.user`.

## 5. Autenticación

### Flujo de login

Cada negocio tiene su propio panel (PWA), que envía el **slug del negocio** junto con las
credenciales. `POST /api/v1/auth/login` (`services/auth-service.js#login`):

1. Busca el negocio por `slug` (`businesses-repository.js#findBySlug`).
2. Busca el usuario por `email` (`users-repository.js#findByEmail`).
3. Compara la contraseña con `bcrypt.compare`. **Si el email no existe**, igual se corre
   `bcrypt.compare` contra un hash dummy generado una sola vez al cargar el módulo, para que el
   tiempo de respuesta no permita distinguir si el email existe (mitigación de timing attack).
4. Verifica que el usuario esté activo (`users.active = 1`) y que tenga una membresía vigente en
   `user_businesses` para ese negocio (`users-repository.js#findMembership`).
5. Si falla cualquiera de los pasos 2 a 4, la respuesta es **siempre la misma**: `401
   INVALID_CREDENTIALS`, sin indicar si falló el email, la contraseña, el negocio o que el
   usuario está inactivo.
6. Si todo es válido, firma un JWT (HS256, `JWT_SECRET`, expiración `JWT_EXPIRES_IN`).

### Payload del token

```json
{ "sub": 123, "businessId": 45, "role": "admin" }
```

`sub` es el id del usuario, `businessId` el negocio para el que se autenticó. El `role` del
token es **informativo únicamente**: no se usa para autorizar nada, porque el middleware `auth`
siempre revalida el rol contra la base en cada request (ver abajo).

### Validación en cada request

El middleware `auth` (`middlewares/auth.js`), además de verificar la firma y la expiración del
token, **consulta la base en cada request**:

1. Verifica el JWT. Token ausente o malformado → `401 UNAUTHORIZED`. Expirado → `401
   TOKEN_EXPIRED`. Firma inválida → `401 INVALID_TOKEN`.
2. Busca el usuario por `sub` y exige que esté activo (`users-repository.js#findById`).
3. Busca la membresía vigente en `user_businesses` para `businessId`
   (`users-repository.js#findMembership`).
4. Si el usuario no existe, está inactivo, o no tiene membresía → `401 UNAUTHORIZED`.
5. `req.user = { id, businessId, role }`, con **`role` leído de la base**, no del token. Esto
   garantiza que un cambio de rol (o la baja de un usuario) tenga efecto inmediato, sin esperar a
   que expire un token ya emitido.

`requireRole(...roles)` lanza `403 FORBIDDEN` si `req.user.role` no está en la lista permitida.

### Catálogo de errores de auth

| Código | HTTP | Cuándo |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Body de `/auth/login` inválido (email, password o businessSlug con formato incorrecto). |
| `INVALID_CREDENTIALS` | 401 | Email, contraseña, negocio o membresía incorrectos, o usuario inactivo (nunca se distingue cuál). |
| `UNAUTHORIZED` | 401 | Token ausente, o válido pero el usuario/membresía ya no existen o el usuario está inactivo. |
| `TOKEN_EXPIRED` | 401 | El JWT venció. |
| `INVALID_TOKEN` | 401 | El JWT tiene firma inválida o está malformado. |
| `FORBIDDEN` | 403 | El rol de `req.user` no está permitido para ese endpoint (`requireRole`). |
| `TOO_MANY_ATTEMPTS` | 429 | Se superó el límite de intentos de `POST /auth/login` (`loginLimiter`). |

## 6. Productos, variantes y movimientos de catálogo

### Modelo

Un producto (`products`) tiene una categoría y una o más variantes (`variants`): la variante es
la unidad con precio y stock. Un producto sin variantes reales se modela como **una** variante sin
valores de atributo. Cada variante puede tener valores de atributo (`variant_values` →
`attribute_values`); todas las variantes de un mismo producto usan siempre el mismo conjunto de
atributos (p. ej. Talle + Color), y no puede haber dos variantes del mismo producto con la misma
combinación de valores (ni activa ni inactiva: si existe una inactiva con esa combinación hay que
reactivarla, no crear otra).

Los códigos de variante son numéricos de 8 dígitos (`id` del producto con padding a 6 + secuencia
de variante con padding a 2; pasa a 3 dígitos si el producto supera 99 variantes), generados en
`utils/codeGenerator.js` después del `INSERT` del producto. Al agregar variantes en una edición, si
el código generado ya existe en el negocio (por ejemplo porque se editó uno a mano), se incrementa
la secuencia hasta encontrar uno libre, dentro de la misma transacción.

`variants.stock` solo se modifica desde `services/stock-service.js` (`increase`/`decrease`), que
exige una conexión de transacción (nunca el pool directo), bloquea las filas con
`SELECT ... FOR UPDATE` y, en `decrease`, valida que ningún resultado quede negativo **antes** de
aplicar ningún `UPDATE` (si alguno queda negativo, lanza `409 INSUFFICIENT_STOCK` y no se escribe
nada).

### Movimientos `product_create` y `product_edit`

- **Alta** (`POST /products`): una sola `withTransaction` — `INSERT products` → variantes con
  stock 0 → códigos → `variant_values` → `INSERT movements` (`type: 'product_create'`,
  `reason: null`) → `movement_items` + `stock.increase` solo para las variantes con
  `initialStock > 0`.
- **Edición** (`PATCH /products/:id`): una sola `withTransaction`, con `SELECT ... FOR UPDATE` del
  producto. `reason` es obligatorio. El `movement` `product_edit` guarda en `details`:
  - `changes`: `{ campo: { before, after } }` para los campos simples del producto.
  - `variantsUpdated`: `{ variantId, changes: { campo: { before, after } } }` por variante editada.
  - `variantsAdded`: variantes nuevas (con su `code`, `price`, `valueIds`).
  - `stockChanges`: `[{ variantId, before, after, delta }]` — `movement_items.quantity` es
    `UNSIGNED` y no puede guardar el signo de un ajuste, por eso los ajustes de stock
    (`stockAdjustment`) viven acá, no en `movement_items`. Esta es la fuente que usará la
    anulación (etapa futura) para revertirlos. Las variantes **agregadas** con `initialStock > 0`
    sí van en `movement_items` del mismo movimiento (son alta de stock, no un ajuste).
- Un error en cualquier paso de la validación o de la escritura revierte **toda** la transacción,
  incluidos los cambios de `name`/`price`/etc. ya "aplicados" antes del error dentro de la misma
  llamada.

## 7. Movimientos: compra de productos, egreso e historial

### Zona horaria

MySQL guarda `created_at` con `DEFAULT CURRENT_TIMESTAMP`, que depende de `@@session.time_zone`,
**no** de la opción `timezone` de `mysql2` (esa opción solo controla cómo el driver convierte
`Date` ↔ string al enviar/leer parámetros, nunca lo que el propio servidor calcula para
`NOW()`/`CURRENT_TIMESTAMP`). Por default `@@session.time_zone` es `'SYSTEM'`, es decir la zona
del sistema operativo del servidor MySQL. Por eso `config/db.js` fuerza, en cada conexión nueva
del pool (`pool.on('connection', ...)`), `SET time_zone = '+00:00'`: toda la base (local y
Hostinger) guarda siempre en UTC, sin depender de la configuración del servidor.

El negocio opera en `BUSINESS_UTC_OFFSET` (`constants/enums.js`, fijo en `'-03:00'`, sin horario de
verano). Los períodos de Inicio usan los mismos días (ver
"Inicio: período y listas"). Los filtros `from`/`to` de `GET /movements` (fechas `YYYY-MM-DD`) se interpretan como días
completos en esa zona y se convierten a un rango UTC armando directamente la fecha con el offset:
`new Date(\`${from}T00:00:00${BUSINESS_UTC_OFFSET}\`)`, dejando que el motor de JS haga la
conversión (nunca se suman o restan horas a mano). `to` es exclusivo: se usa el inicio del día
siguiente a `to` en esa misma zona.

### Compra de productos (`POST /movements/stock-in`) y egreso (`POST /movements/stock-out`)

Ambos abren una única `withTransaction` y reutilizan `stock-service.js` y
`movements-repository.js` de la etapa anterior (sin cambios: la columna `movement_items.restock`
no se usa todavía — queda con su default `1` incluso en egresos; su semántica real es para las
devoluciones de una etapa futura, donde sí importa si el ítem vuelve o no al stock. La anulación de
un movimiento decide cómo revertirlo por su `type`, no por `restock`).

- **Compra de productos** (`stock_in`): solo `admin`. `reason` opcional; `unitCost` obligatorio en
  cada ítem, `price` y `extraCosts` opcionales. Valida que cada `variantId` pertenezca al negocio
  (`variants-repository.findByIdsWithProductActive`) y que tanto la variante como su producto estén
  activos → si no, `422 VARIANT_INACTIVE`. Inserta el `movement` con `details: null`, los
  `movement_items` (`unit_price` = solo el costo de compra), la fila en `purchases` (`goods_total`)
  y las de `purchase_extra_costs` (montos reales, sin redondear), llama a `stock-service.increase`,
  deja en cada variante el costo final y el precio, y guarda en `details`
  `{ stockChanges, variantsUpdated, extraPerUnit }`.
- **Adicional por unidad** (`utils/purchase-costs.js`): suma de los adicionales ÷ unidades de la
  compra, redondeado una sola vez al múltiplo de $50 más cercano (un empate sube). Costo final =
  costo de compra + adicional. No se acumula entre compras. Si el total no entra en
  `DECIMAL(12,2)`, `400 AMOUNT_TOO_LARGE`.
- **Detalle**: cada línea suma `finalCost` y `finalSubtotal` (en el egreso van en `null`), y la
  compra `extraCosts`, `extraTotal`, `extraPerUnit` y `purchaseTotal`. Las compras anteriores a los
  adicionales no tienen fila en `purchases` y salen con `extraCosts: []`.
- **Proveedor y pagos** (`services/purchases-service.js`, solo `admin`): `POST /movements/stock-in`
  acepta `supplierName`, `payment` (mercadería) y `extraCosts[].payment`; todo se guarda en la misma
  transacción. Después, `POST /purchases/:id/payments` (`extraCostId` ausente o `null` = mercadería)
  y `POST /purchases/:id/payments/:paymentId/void`; los dos devuelven el bloque `purchase`, el mismo
  del detalle. Un pago no puede superar lo que falta de su concepto. `paid_amount` y
  `payment_status` salen siempre de los pagos activos; la deuda usa los montos reales, sin el ajuste
  a $50, y un concepto de $0 queda `paid`. Sin fila en `purchases`: `purchase: null`.
- **Historial y eventos**: cada compra trae `purchase: { supplierName, total, balance,
  paymentStatus }`; `type=purchase_unpaid` filtra las activas con algo sin pagar. El detalle suma un
  evento `purchase_payment` por pago (también los anulados), con `concept` (`null` = mercadería).
  El vendedor no recibe nada de esto (`utils/hide-costs.js`, también en historial y dashboard).
- **Anular y recuperar**: anular la compra anula sus pagos activos (motivo
  `Anulación de la compra C-XXXX`) y guarda sus ids en `details.voidedPurchasePaymentIds`;
  `paid_amount` queda como estaba. Recuperar reactiva solo esos y recalcula.
- **Orden de bloqueo**: movimiento → compra (`purchases`) → pagos (`purchase_payments`); es el mismo
  al pagar, anular un pago, anular la compra y recuperarla. Anular sigue después con productos y
  variantes.
- **`purchaseCost`** (`GET /variants` y `/variants/by-code/:code`): costo de la última compra activa
  sin adicionales; si nunca se compró, el `cost`. Como todos los datos de costo, el vendedor no lo
  recibe (`utils/hide-costs.js`).
- **Referencia**: `C-` + id con padding a 4 (`C-0058`). El buscador del historial también acepta las
  viejas `I-`.
- **Egreso**: solo `admin`. `reason` obligatorio. Permite variantes inactivas (sirve para sacar el
  remanente de algo discontinuado). Mismo flujo con `stock-service.decrease`: si falta stock en
  cualquier ítem, lanza `409 INSUFFICIENT_STOCK` **antes** de aplicar ningún `UPDATE` de stock; como
  el `INSERT` del movimiento y sus `movement_items` están en la misma transacción, el rollback los
  revierte también — no queda ningún rastro del intento fallido.
- Variantes de otro negocio o inexistentes → `422 INVALID_REFERENCE`.

### Historial (`GET /movements`) y detalle (`GET /movements/:id`)

Lectura para `admin` y `seller`. El listado filtra por `type`, `status` (default `'active'`; la
papelera de anulados es una etapa futura), `from`/`to`, `userId` y `variantId` — este último
incluye movimientos donde la variante aparece en `movement_items` **o** en
`details.stockChanges` (ajustes de stock de una edición de producto), con
`JSON_CONTAINS(details->'$.stockChanges', JSON_OBJECT('variantId', ?))`. Devuelve
`itemsCount`/`totalQuantity` por movimiento calculados con una segunda consulta agregada
(`GROUP BY movement_id` sobre los ids de la página), sin N+1. El detalle arma los `items` con sus
`values` de atributo con el mismo patrón de dos consultas con `IN` + agrupado en JS que usa
`products-service.js`.

`collected`, `purchasePaid` y `excludeExchange` son los filtros de las listas de Inicio (ver
"Inicio: período y listas").

Un movimiento de otro negocio responde `404 NOT_FOUND` (nunca revela que existe en otro negocio).

## Anulación, recuperación y papelera

- `POST /movements/:id/void` (`reason` obligatorio) y `POST /movements/:id/restore` (`reason`
  opcional): solo `admin`.
- `GET /movements/trash`: solo `admin`. Mismos filtros que el historial. Se declara antes
  de `GET /movements/:id`.

Anular pone `status = 'voided'`, completa `voided_*` y revierte el efecto. Recuperar vuelve a
`'active'`, deja `voided_*` en `NULL` y aplica el efecto otra vez. Como eso borra quién anuló,
cada operación agrega una entrada a `details.audit`:
`{ action: 'void' | 'restore', at, by: { id, name }, reason }`.

| Tipo | Anular | Recuperar |
|---|---|---|
| `stock_in` | Resta sus items | Los suma |
| `stock_out` | Suma sus items | Los resta |
| `product_create` | Sin otros movimientos activos del producto (`PRODUCT_IN_USE`). Resta el stock inicial y desactiva producto y variantes | Reactiva y suma el stock inicial |
| `product_edit` | Solo la última edición activa (`NOT_LATEST_EDIT`). Campos a `before`, ajustes de stock inversos, variantes agregadas desactivadas y sin su stock inicial | Misma condición. Campos a `after`, ajustes otra vez, variantes agregadas reactivadas |

`VOID_NOT_SUPPORTED` queda reservado para tipos nuevos: hoy todos se pueden anular. No se puede recuperar nada de un producto
cuya creación está anulada (`409 PRODUCT_VOIDED`). Un campo sin `before` en `details` no se puede
restaurar: el resto se revierte igual y la respuesta trae `partial: true` y
`notReverted: [{ entity, id, field }]`.

Cada operación corre en una sola `withTransaction` con aislamiento `READ COMMITTED`, para que las
validaciones vean lo confirmado mientras esperaban un bloqueo. Orden de bloqueo: **movimiento/venta →
compra → cobros o pagos de la compra → productos (por id) → variantes (por id)**. Se valida todo el stock antes de escribir; si algo
falla no se aplica nada. Un deadlock responde `409 LOCK_CONFLICT`.

## Configuración del negocio y stock bajo

- Tabla `business_settings`, una fila por negocio: `low_stock_threshold` y `suggested_markup`, de 0 a
  999 (`0` = apagado). Sin fila se usan 0 y 0; la crea el primer `PUT` (`INSERT … ON DUPLICATE KEY
  UPDATE`). El alta de un negocio no la crea.
- `GET` y `PUT /business-settings`: solo `admin` (`SETTINGS_ROLES`), porque con el precio y el
  porcentaje se puede deducir el costo. `business_id` sale del JWT.
- El rango lo valida la API. En la base solo `suggested_markup` tiene `CHECK` (igual que producción).
- `GET /dashboard` suma `lowStockCount` (total) y `lowStock` (las 5 primeras): variantes activas de
  productos activos con `0 < stock <= umbral`, ordenadas por stock, nombre del producto e id. Las de
  stock 0 cuentan en `outOfStockCount`, nunca en las dos. Es una sola consulta. La ven `admin` y `seller`.
- La API no calcula precios sugeridos: lo hace cada front.

## Inicio: período y listas

Todos los cálculos se hacen en la API; el front solo muestra. Contrato y reglas de negocio:
`README.md`, "Inicio (dashboard)".

- `GET /dashboard?period=today|week|month|quarter|year` (default `today`;
  `validators/dashboard-validator.js`, inválido → `400`). `resolvePeriodRange` toma 1/7/30/90/365 días
  calendario de Mendoza contando hoy (`PERIOD_DAYS`) y devuelve el rango UTC `[fromUtc, toUtc)`.
- Respuesta: los campos anteriores sin cambios, más `period` (`salesTotal`, `collected`, `costsPaid`)
  y `current` (`pendingCount`, `pendingSales`, `purchaseDebt`, `stockValue`, `stockShortage`).
  Las consultas van en paralelo.
- **Roles:** el service fuerza `today` para el vendedor y no ejecuta las consultas de `collected`,
  `costsPaid`, `purchaseDebt`, `stockValue` ni `stockShortage`; recibe solo `salesTotal` y pendientes.
  Esos cinco nombres están además en `utils/hide-costs.js`, como segunda barrera.
- **Pendiente / terminada:** terminada = activa + pagada por completo + entregada; pendiente = activa a
  la que le falta pago o entrega.
- **Cobrado** = cobros activos menos reintegros, cada uno por su fecha; se resta con signo
  (`signedMoney`). **Deuda** = mercadería + adicionales − pagado, de compras activas.
- **`stockValue`** y **`stockShortage`**: solo variantes activas de productos activos. En falta =
  `stock = 0` o `stock <= low_stock_threshold`; con umbral 0, solo stock 0.
- **Reglas compartidas** entre Inicio y las listas, para que los números coincidan:
  `STOCK_SHORTAGE_CONDITION` (`utils/stock-shortage.js`) y `NOT_EXCHANGE_SALE`
  (`repositories/movements-repository.js`).
- **`GET /movements`**: `collected=1` y `purchasePaid=1` (solo `admin`, `403` al vendedor, no
  combinables) filtran por fecha de pago en vez de fecha del movimiento y agregan `periodAmount` por
  fila y `periodTotal` de todo lo filtrado. `collected` incluye las devoluciones con reintegro, porque
  `collected` de Inicio es neto. `excludeExchange=1` saca las ventas de reemplazo.
- **`GET /products?stock=low`**: productos activos con alguna variante en falta. `total` cuenta
  productos; `shortageCount`, variantes (es lo que coincide con `stockShortage.total`). Cada producto
  trae `shortageVariants`, con la misma regla (`utils/stock-shortage.js`).

## Ventas

Una venta es un movimiento `type: 'sale'` más una fila en `sales` (misma id: `sales.movement_id`).
El número visible es `V-` + id con padding a 4 (`V-0248`). Vender, consultar y entregar:
`SALE_ROLES` (`admin` y `seller`). `SALE_ROLES` y `PAYMENT_ROLES` van aparte de `MOVEMENT_ROLES`
en `constants/permissions.js`.

### Reglas

- Solo variantes activas de productos activos. El precio unitario sale siempre de
  `variants.price`; el cliente no lo manda.
- Descuentos en monto: por línea (hasta su subtotal) y uno global (hasta la suma de las líneas).
  `línea = precio × cantidad − descuento`, `total = Σ líneas − descuento global`. En el detalle,
  `subtotal` es la suma de las líneas y `sales.discount` guarda solo el global.
- Las cuentas se hacen en centavos enteros (`toCents`/`fromCents` en `utils/money.js`).
- Nombre y teléfono del cliente son obligatorios en toda venta, por eso anular un cobro nunca
  choca con `chk_sales_customer`. La base solo exige el nombre; el teléfono lo exige la API.
- `payment_status`: `paid` si lo pagado iguala al total (incluye total 0), `pending` si no se
  pagó nada, `partial` en el medio.
- Cada fila de la venta es normal o por encargo (`isBackorder`) y tiene su propia entrega
  (`movement_items.is_delivered`, `delivered_at`, `delivered_by`). Una variante puede ir en dos filas
  solo si una es normal y la otra por encargo.
- La fila normal descuenta stock al vender, se entregue o no. El encargo nace pendiente y descuenta
  recién al entregarse, contra el stock físico.
- Disponible para vender = `max(0, stock − encargos sin entregar de ventas activas)`. Rige para la venta
  y el reemplazo de un cambio; el egreso, la edición y la entrega se controlan contra el stock físico.
  Un encargo se puede cargar sin stock.
- `delivery_status`: `delivered` si están todas las filas entregadas, `pending` si ninguna, `partial` en
  el medio. `sales.delivered_at` y `delivered_by` se cargan recién cuando está todo entregado.
- Un cambio no admite encargos.

### `POST /sales`

Body: `items: [{ variantId, quantity, discount?, isBackorder? }]` (`isBackorder` por defecto `false`) y
`delivered` (por defecto `true`; no aplica a los encargos). Cada ítem de la respuesta trae además `id`,
`isBackorder`, `isDelivered` y `deliveredAt`.

Una sola `withTransaction`: bloqueo de las variantes (con su producto) por id → validación →
encargos sin entregar de esas variantes → cálculo → `movements` → `movement_items` (con `unit_price`,
`discount` y la entrega) → `stock.decrease` (solo filas normales) → `details.stockChanges` → `sales` →
`sale_payments`.

### `POST /sales/:id/deliver`

Body opcional `{ itemIds: [id] }` (1 a 400, los `id` de las filas); sin `itemIds` se entrega todo lo
pendiente. Devuelve la venta.

Orden de bloqueo: venta y movimiento → productos → variantes. Solo los encargos mueven stock: sin stock
suficiente, `409 INSUFFICIENT_STOCK` y no se entrega ninguna fila. `400 ITEM_NOT_IN_SALE` si un id no es
de la venta; `409 ALREADY_DELIVERED` si la venta o alguna fila elegida ya estaba entregada.

### Lo que muestran las lecturas

- `GET /variants` y `/variants/by-code/:code`: además de `stock`, `reserved` (encargado y sin entregar en
  ventas activas) y `available = max(0, stock − reserved)`.
- `GET /sales`: cada fila trae `isBackorder` (nada entregado y todo por encargo; no se guarda en la base).
  `deliveryStatus` admite `partial`.
- `GET /movements`, la papelera e Inicio (`pendingSales` y `recentMovements`): `isBackorder` y
  `pendingItems: [{ name, quantity }]`, lo que falta entregar sumado por variante. `pendingItems` va vacío
  si la venta no tiene encargos, ya está entregada o está anulada.
- `GET /movements/:id` de una venta: cada ítem de `sale.items` trae el `stock` actual. Los eventos
  `delivered` son uno solo con `data: {}` si se entregó todo de una vez; si no, uno por cada entrega
  (mismo momento y usuario) con `data.items: [{ name, values, quantity }]`.
- Historial del producto: un encargo resta unidades recién al entregarse.

### Anular y recuperar una venta

Se usan los endpoints de movimientos (`/movements/:id/void` y `/restore`), solo `admin`.

- **Anular**: suma al stock las filas normales y los encargos entregados (un encargo sin entregar no
  devuelve nada), anula los cobros activos (motivo
  `Anulación de la venta V-XXXX`) y guarda sus ids en `details.voidedPaymentIds`. `paid_amount` y
  `payment_status` quedan como estaban.
- **Recuperar**: resta el stock (`409 INSUFFICIENT_STOCK` si no alcanza), reactiva **solo** los
  cobros de `details.voidedPaymentIds` y recalcula `paid_amount` y `payment_status`. Los encargos sin
  entregar vuelven a quedar pendientes sin mover stock; con su variante dada de baja,
  `409 VARIANT_INACTIVE`.
- `409 SALE_HAS_RETURNS`: tiene devoluciones activas (`movement_ref_id` = la venta).
- `409 EXCHANGE_SALE`: la venta nació de un cambio (`details.exchangeSaleId` de una devolución).
  Anular la bloquea una devolución activa; recuperar, cualquiera, activa o anulada.
- El stock sale solo de los items; `details.stockChanges` de la venta no se suma.

Para las devoluciones: `voidSaleInTransaction(conn, user, saleId, reason)` y
`restoreSaleInTransaction(conn, user, saleId, reason)`, en `voids-service.js`, hacen lo mismo
dentro de una transacción ya abierta (con `readCommitted: true`) y no validan `EXCHANGE_SALE`.

## Devoluciones y cambios

Una devolución es un movimiento `type: 'return'` con `movement_ref_id` = la venta original; no hay
tabla propia. Número visible: `D-` + id con padding a 4. Devuelven `admin` y `seller`
(`RETURN_ROLES`). `reason` obligatorio (3–255).

### Reglas

- Solo sobre ventas activas, pagadas y entregadas: `409 SALE_NOT_SETTLED` si no; `409 SALE_VOIDED`
  si está anulada; `404` si no existe o es de otro negocio.
- Ítems `[{ variantId, quantity, damaged }]`. La unicidad es por el par `(variantId, damaged)`; para
  `RETURN_EXCEEDS_SOLD` se suman dañadas y sanas de la misma variante:
  `cantidad ≤ vendido − ya devuelto` (devoluciones activas). Una variante que no estaba en la venta es
  `400 RETURN_ITEM_NOT_IN_SALE`.
- `damaged: true` → `movement_items.restock = 0` y el stock no cambia. `false` → `restock = 1` y
  `stock.increase`.
- **Crédito por unidad** (centavos enteros, redondeo hacia abajo, `BigInt` en el producto):
  `unitCredit = floor(lineTotal × total ÷ (subtotal × quantity))`, con `lineTotal = precio × cantidad −
  descuento de línea`. Con `subtotal = 0`, `unitCredit = 0`. `credit = Σ unitCredit × quantity`.
  `movement_items.unit_price` de la devolución guarda `unitCredit`, así `GET /returns/:id` no recalcula.
- Como `unitCredit` es fijo y se redondea hacia abajo, la suma de los créditos de una línea nunca
  supera lo que el cliente pagó por ella, sin importar en cuántas devoluciones se reparta.

### Ejemplo numérico

Venta: A = 3 × $100 con descuento de línea $30 (línea $270); B = 1 × $100 (línea $100); subtotal $370,
descuento global $37, total $333 (factor 0,9).

| Línea | Cálculo | unitCredit |
|---|---|---|
| A | 27000 × 33300 ÷ (37000 × 3) | $81.00 |
| B | 10000 × 33300 ÷ 37000 | $90.00 |

Devolver 1 de A → $81. Devolver 3 de A en tres devoluciones → $243, lo pagado por A.

### Resolución

- `refund`: se reintegra todo el crédito; `refundMethod` obligatorio si el crédito es > 0
  (`400 REFUND_METHOD_REQUIRED`). Con crédito 0 se registra con `refundAmount` 0 y `refundMethod` null.
- `exchange` (`exchange: { items, payments? }`): crea en la misma transacción la venta del reemplazo con
  `createSaleWithConn` (mismo cliente, entregada, `discount = min(crédito, subtotal del reemplazo)`,
  `notes = "Cambio — devolución D-XXXX de la venta V-XXXX"`). Reemplazo > crédito: la diferencia se cobra con
  `exchange.payments` (si no, queda pendiente). Reemplazo ≤ crédito: total 0 (paid) y `refundAmount =
  crédito − descuento`, con `refundMethod` obligatorio si es > 0.
- `movements.details` = `{ stockChanges, resolution, credit, refundAmount, refundMethod, exchangeSaleId }`
  (montos como string decimal).

### Flujo y bloqueos

Una `withTransaction` (`READ COMMITTED`). Orden: **venta → cobros → variantes**. Las variantes devueltas
sanas y las del reemplazo se bloquean juntas, por id, antes de escribir (evita deadlocks entre cambios
cruzados). Cualquier error revierte todo: ni devolución, ni venta nueva, ni stock a medias.

`GET /returns/:id` y `GET /sales/:id` (`returns[]` y `returnedQuantity` por ítem).

### Anular y recuperar una devolución

Mismos endpoints de movimientos (`/movements/:id/void` y `/restore`), solo `admin`.

- **Anular**: resta el stock de los ítems con `restock = 1` (`409 INSUFFICIENT_STOCK` si ya no están);
  los dañados no tocan stock. Si fue un cambio, anula también la venta del reemplazo (su stock vuelve y
  sus cobros activos se anulan, ids en `details.voidedPaymentIds`). Si esa venta tiene devoluciones
  activas, `409 SALE_HAS_RETURNS`.
- **Recuperar**: vuelve a validar `RETURN_EXCEEDS_SOLD` contra las devoluciones activas de la venta
  original y `PRODUCT_VOIDED` (productos de la devolución y del cambio); suma el stock sano y recupera la
  venta del cambio, reactivando solo sus `voidedPaymentIds`. Si la venta original está anulada,
  `409 SALE_VOIDED`. No se revalida que la venta siga cobrada.
- El crédito y el reintegro se leen de `details` y `movement_items.unit_price`; nunca se recalculan.
  El reintegro no genera cobros, así que no hay dinero que revertir.
- `details.audit` registra cada operación en la devolución y en la venta del cambio.
- Orden de bloqueo: devolución → venta original → venta y movimiento del cambio → cobros del cambio →
  productos → variantes. El stock de la devolución y el del cambio se planifican juntos (se netean) y se
  aplican una sola vez; el 409 lista todos los faltantes.

| Código | HTTP | Cuándo |
|---|---|---|
| `RETURN_EXCEEDS_SOLD` | 400 | Más de lo vendido menos lo ya devuelto (`details`: `variantId`, `sold`, `returned`, `requested`) |
| `RETURN_ITEM_NOT_IN_SALE` | 400 | Una variante no estaba en la venta |
| `REFUND_METHOD_REQUIRED` | 400 | Hay monto a reintegrar y falta `refundMethod` |
| `SALE_NOT_SETTLED` | 409 | La venta no está pagada y entregada |

## Cobros

Los cobros no generan movimientos; la auditoría queda en `sale_payments`. Cobrar: `admin` y
`seller`. Anular un cobro: solo `admin`, con motivo.

Orden de bloqueo: **venta/movimiento → cobros → variantes**. `paid_amount` se recalcula como la
suma de los cobros activos dentro de la misma transacción, con la venta bloqueada. Al anular, el
`sale_id` del cobro se lee **antes** de abrir la transacción: una lectura sin lock adentro fijaría
la foto de REPEATABLE READ antes de tener el bloqueo, y la suma podría ignorar un cobro recién
confirmado.

## Errores de ventas y cobros

| Código | HTTP | Cuándo |
|---|---|---|
| `CUSTOMER_DATA_REQUIRED` | 400 | Falta el nombre o el teléfono del cliente |
| `INVALID_DISCOUNT` | 400 | Un descuento supera su subtotal |
| `PAYMENTS_EXCEED_TOTAL` | 400 | Los cobros iniciales superan el total |
| `AMOUNT_TOO_LARGE` | 400 | El importe no entra en `DECIMAL(12,2)` |
| `INVALID_PAYMENT_AMOUNT` | 400 | Cobro o pago de compra de 0 o mayor al saldo (`details.balance`) |
| `INSUFFICIENT_STOCK` | 409 | Falta stock (`details`: `variantId`, `available`, `requested`) |
| `ALREADY_DELIVERED` | 409 | La venta o una fila elegida ya estaba entregada |
| `ITEM_NOT_IN_SALE` | 400 | Al entregar, un `itemIds` no es de la venta |
| `SALE_VOIDED` | 409 | La venta está anulada |
| `SALE_ALREADY_PAID` | 409 | La venta no tiene saldo |
| `PURCHASE_VOIDED` | 409 | Pagar o anular un pago de una compra anulada |
| `PURCHASE_WITHOUT_PAYMENTS` | 409 | La compra es anterior a los pagos (no tiene fila en `purchases`) |
| `PURCHASE_ALREADY_PAID` | 409 | El concepto no tiene saldo |
| `PAYMENT_ALREADY_VOIDED` | 409 | El cobro o el pago de la compra ya estaba anulado |
| `INVALID_REFERENCE` | 422 | Una variante no es del negocio |
| `VARIANT_INACTIVE` | 422 | La variante o su producto están inactivos |
