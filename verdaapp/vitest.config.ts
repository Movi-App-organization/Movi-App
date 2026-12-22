import { defineConfig } from 'vitest/config'

// Solo lógica pura y la capa HTTP: entorno node, sin DOM. La zona horaria del proceso es Tokio a
// propósito: si algo de la app depende de la hora del dispositivo, los tests de fechas lo delatan.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: {
      TZ: 'Asia/Tokyo',
      VITE_API_URL: 'http://api.test/api/v1',
      VITE_BUSINESS_SLUG: 'test-negocio',
      VITE_BUSINESS_NAME: 'Negocio de prueba',
      VITE_THEME: 'default',
    },
  },
})
