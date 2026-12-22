/** Hora actual en ms. Un solo lugar para pedirla desde manejadores de eventos (y poder fijarla en tests). */
export const nowMs = (): number => Date.now()
