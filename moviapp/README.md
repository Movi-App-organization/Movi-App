# Movi — Panel (PWA)

Base de la PWA de gestión de stock y ventas de Movi App. Es la misma aplicación para todos los
negocios: cada deploy en Hostinger corresponde a **un** negocio, configurado por variables de
entorno (`VITE_BUSINESS_SLUG`, `VITE_BUSINESS_NAME`, etc.). El ícono instalado es siempre el de
Movi; el nombre de la app (y el panel que se ve dentro) es el del negocio.

## Requisitos

- Node.js >= 24
- Dependencias ya instaladas en este paquete (ver `package.json`): React 19, React Router,
  TanStack Query, React Hook Form + Zod, Tailwind CSS v4, `vite-plugin-pwa`, `lucide-react`.

## Configuración por negocio

Cada negocio tiene su propio archivo `.env.<negocio>` con estas variables (validadas con Zod en
`src/config/env.ts`; si falta o es inválida alguna, la app muestra una pantalla de error en vez de
arrancar a medias):

| Variable | Descripción |
|---|---|
| `VITE_API_URL` | URL base de la API de ese negocio, incluyendo `/api/v1` (ej.: `https://api.negocio.com/api/v1`). |
| `VITE_BUSINESS_SLUG` | Slug del negocio (el mismo que usa `POST /auth/login`). |
| `VITE_BUSINESS_NAME` | Nombre a mostrar (login, sidebar, `<title>`, manifest de la PWA). |
| `VITE_BUSINESS_LOGO` | URL opcional del logo del negocio. Si no se define, se muestran las iniciales. |
| `VITE_THEME` | `default` (azul, radios redondeados) o `verda` (colores/tipografía/radios de Verda). |

Ya existen dos archivos de ejemplo commiteados (sin secretos):

- `.env.verda` — Verda Clothing, apunta a la API de producción (completar la URL real antes de
  deployar).
- `.env.demo` — mismo negocio (`verda`) pero contra la API local (`npm run dev` dentro de `/api`),
  con el tema `default`. Útil para probar login como `admin` o `seller` sin tocar producción.

## Desarrollo

```powershell
npm run dev:verda
```

```powershell
npm run dev:demo
```

(`npm run dev` a secas usa el `.env` que exista, si lo hay, sin un negocio predefinido.)

## Build

```powershell
npm run build:verda
```

```powershell
npm run build:demo
```

Cada comando corre `tsc -b && vite build --mode <negocio>` y deja el resultado en `dist/`, leyendo
`.env.<negocio>` (Vite carga `.env.<mode>` automáticamente con `--mode`).

## Deploy en Hostinger

Un deploy de Hostinger = un negocio. Configuración del sitio (preset "Vite" / Node estático):

- **Directorio raíz**: `app`
- **Build command**: `npm run build:<negocio>` (ej.: `npm run build:verda`) — o `npm run build` si
  las variables se cargan como entorno del build en vez de con un archivo `.env.<negocio>`.
- **Output / carpeta publicada**: `dist`
- **Node.js version**: 24.x
- **Variables de entorno**: si Hostinger permite setearlas en el panel del sitio (en vez de usar
  `.env.<negocio>` del repo), cargar las mismas claves de la tabla de arriba con el prefijo
  `VITE_` tal cual.
- **Dominio**: un subdominio o dominio propio por negocio (ej. `panel.verda.com.ar`).
- **CORS**: `CORS_ORIGINS` en la API de ese negocio debe incluir el subdominio exacto desde el que
  se sirve este panel.
- **SPA fallback**: `public/.htaccess` ya redirige cualquier ruta que no sea un archivo real a
  `index.html`, para que las rutas de React Router (`/productos`, `/movimientos`, etc.) funcionen
  al recargar la página o entrar por link directo.
- **PWA**: `vite-plugin-pwa` genera el manifest y el service worker (precachea el shell de la app;
  las requests a `/api/...` nunca se cachean, siempre van a la red). Los íconos en `public/`
  (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`,
  `favicon.svg`, `favicon-32.png`, `favicon-16.png`) son placeholders del isotipo de Movi; si un
  negocio quiere su propio ícono instalado, se reemplazan esos mismos 7 archivos.

No se ejecuta ningún comando de deploy desde acá: esta sección es solo la documentación que pide
el panel de Hostinger al configurar el sitio.
