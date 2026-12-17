-- SOLO LECTURA. Busca montos con centavos distintos de cero en la base de producción.
-- Después de la Fase 0 la API solo acepta pesos enteros: si algo de esto da más de 0,
-- hay que decidir qué hacer con esos datos ANTES de conectar las pantallas (Fase 1).
-- Correrlo a mano en producción; el código y los tests nunca lo ejecutan.

-- 1. Cuántas filas tienen centavos, por campo (todo en 0 = no hay nada que corregir).
SELECT 'variants.price' AS campo, COUNT(*) AS filas_con_centavos
  FROM variants WHERE price <> FLOOR(price)
UNION ALL SELECT 'movement_items.unit_price (precio, crédito por unidad, costo de ingreso)', COUNT(*)
  FROM movement_items WHERE unit_price IS NOT NULL AND unit_price <> FLOOR(unit_price)
UNION ALL SELECT 'movement_items.discount', COUNT(*)
  FROM movement_items WHERE discount <> FLOOR(discount)
UNION ALL SELECT 'sales.total', COUNT(*)
  FROM sales WHERE total <> FLOOR(total)
UNION ALL SELECT 'sales.discount (descuento general)', COUNT(*)
  FROM sales WHERE discount <> FLOOR(discount)
UNION ALL SELECT 'sales.paid_amount', COUNT(*)
  FROM sales WHERE paid_amount <> FLOOR(paid_amount)
UNION ALL SELECT 'sale_payments.amount', COUNT(*)
  FROM sale_payments WHERE amount <> FLOOR(amount)
UNION ALL SELECT 'movements.details.credit (devoluciones)', COUNT(*)
  FROM movements
  WHERE type = 'return' AND JSON_EXTRACT(details, '$.credit') IS NOT NULL
    AND CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.credit')) AS DECIMAL(14,2))
        <> FLOOR(CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.credit')) AS DECIMAL(14,2)))
UNION ALL SELECT 'movements.details.refundAmount (devoluciones)', COUNT(*)
  FROM movements
  WHERE type = 'return' AND JSON_EXTRACT(details, '$.refundAmount') IS NOT NULL
    AND CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.refundAmount')) AS DECIMAL(14,2))
        <> FLOOR(CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.refundAmount')) AS DECIMAL(14,2)));

-- 2. Cuáles son (hasta 50 por campo), con su negocio, para poder revisarlas una por una.
(SELECT 'variants.price' AS campo, business_id, id, price AS valor
   FROM variants WHERE price <> FLOOR(price) ORDER BY id LIMIT 50)
UNION ALL
(SELECT 'sales.total', business_id, movement_id, total
   FROM sales WHERE total <> FLOOR(total) ORDER BY movement_id LIMIT 50)
UNION ALL
(SELECT 'sales.discount', business_id, movement_id, discount
   FROM sales WHERE discount <> FLOOR(discount) ORDER BY movement_id LIMIT 50)
UNION ALL
(SELECT 'sales.paid_amount', business_id, movement_id, paid_amount
   FROM sales WHERE paid_amount <> FLOOR(paid_amount) ORDER BY movement_id LIMIT 50)
UNION ALL
(SELECT 'sale_payments.amount', business_id, id, amount
   FROM sale_payments WHERE amount <> FLOOR(amount) ORDER BY id LIMIT 50)
UNION ALL
(SELECT 'return.credit', business_id, id, JSON_UNQUOTE(JSON_EXTRACT(details, '$.credit'))
   FROM movements
   WHERE type = 'return' AND JSON_EXTRACT(details, '$.credit') IS NOT NULL
     AND CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.credit')) AS DECIMAL(14,2))
         <> FLOOR(CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.credit')) AS DECIMAL(14,2)))
   ORDER BY id LIMIT 50)
UNION ALL
(SELECT 'return.refundAmount', business_id, id, JSON_UNQUOTE(JSON_EXTRACT(details, '$.refundAmount'))
   FROM movements
   WHERE type = 'return' AND JSON_EXTRACT(details, '$.refundAmount') IS NOT NULL
     AND CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.refundAmount')) AS DECIMAL(14,2))
         <> FLOOR(CAST(JSON_UNQUOTE(JSON_EXTRACT(details, '$.refundAmount')) AS DECIMAL(14,2)))
   ORDER BY id LIMIT 50)
UNION ALL
(SELECT 'movement_items.unit_price', business_id, id, unit_price
   FROM movement_items WHERE unit_price IS NOT NULL AND unit_price <> FLOOR(unit_price) ORDER BY id LIMIT 50)
UNION ALL
(SELECT 'movement_items.discount', business_id, id, discount
   FROM movement_items WHERE discount <> FLOOR(discount) ORDER BY id LIMIT 50);
