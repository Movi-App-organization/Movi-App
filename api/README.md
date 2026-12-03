# Movi API

API REST multinegocio (multi-tenant) de gestión de stock y ventas de Movi App. Cada negocio se
aísla dentro de una única base MySQL mediante `business_id`. Basada en movimientos: todo cambio de
stock o de productos queda registrado como un movimiento con fecha, hora y usuario.

## Requisitos

- Node.js >= 20
- MySQL 8

## Instalación

Este paquete es parte de un workspace de npm: la instalación se hace desde la raíz del repo, no
desde `api/`.

```powershell
cd ..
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

## Deploy en Hostinger

Hostinger exige un `package.json` en la raíz del repositorio (no permite elegir una subcarpeta),
por eso el repo está armado como workspace de npm con `api` como único paquete.

Configuración de la app Node.js en el panel de Hostinger:

- **Entry file**: `api/src/server.js`
- **Build command**: vacío (no hay paso de build)
- **Node.js version**: 20 o 22
- **Variables de entorno**: se cargan desde el panel de Hostinger (las mismas claves que
  `.env.example`), nunca desde un archivo `.env` subido al servidor.

La futura PWA (carpeta `app/`) no forma parte de este workspace: se despliega por separado.

## Documentación

Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para las capas, reglas obligatorias y el plan de
archivos de los próximos módulos.
