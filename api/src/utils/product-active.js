// Qué hizo una edición con el producto: false = baja, true = reactivación, null = no lo tocó.
// Sale de details.changes.active, así vale también para las bajas ya registradas.
export const productActiveChange = (details) => details?.changes?.active?.after ?? null;
