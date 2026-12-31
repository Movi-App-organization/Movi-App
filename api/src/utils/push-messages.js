// Textos de las notificaciones push.

// Con el umbral apagado (0) solo se avisa al llegar a 0.
export function lowStockMessage(businessName, variantName, stock, threshold) {
  if (threshold === 0) return { title: `${businessName}: sin stock`, body: variantName };
  const left = stock === 0 ? 'sin stock' : stock === 1 ? 'queda 1' : `quedan ${stock}`;
  return { title: `${businessName}: stock bajo`, body: `${variantName}: ${left}` };
}
