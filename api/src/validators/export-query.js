import { z } from 'zod';

// La exportación valida con el MISMO schema que su listado; lo único que ignora es el paginado, porque
// siempre sale completa.
export const ignorePaging = (listSchema) => z.preprocess(({ page, limit, ...filters }) => filters, listSchema);
