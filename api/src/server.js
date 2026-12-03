import { env } from './config/env.js';
import app from './app.js';
import { ping, closePool } from './config/db.js';

const server = app.listen(env.PORT, async () => {
  console.log(`Servidor escuchando en el puerto ${env.PORT} (${env.NODE_ENV})`);

  try {
    await ping();
    console.log('DB conectada');
  } catch (error) {
    console.log(`DB no disponible: ${error.code ?? error.message}`);
  }
});

async function shutdown() {
  console.log('Cerrando servidor...');
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

process.on('unhandledRejection', (reason) => {
  console.error('Promesa rechazada sin manejar:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Excepción no capturada:', error);
});
