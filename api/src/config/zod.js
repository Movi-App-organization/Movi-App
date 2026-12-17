import { z } from 'zod';

// Mensajes de validación de Zod en español. Se importa antes que cualquier validator.
z.config(z.locales.es());
