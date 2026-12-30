// Falta de stock: en 0, o hasta el umbral. Sin configuración o con umbral 0 quedan solo las de 0.
// Espera los alias `v` (variants) y `bs` (business_settings, con LEFT JOIN). La comparten el bloque
// stockShortage de Inicio y el filtro stock=low de productos, para que cuenten lo mismo.
export const STOCK_SHORTAGE_CONDITION = '(v.stock = 0 OR v.stock <= bs.low_stock_threshold)';
