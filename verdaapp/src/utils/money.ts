/** Un monto de la API que no son pesos enteros (trae centavos o no es un número). */
export class MoneyFormatError extends Error {
  value: unknown

  constructor(value: unknown) {
    super(`Monto inválido de la API: ${JSON.stringify(value)} (se esperaban pesos enteros)`)
    this.name = 'MoneyFormatError'
    this.value = value
  }
}

const API_MONEY = /^-?\d{1,12}(\.0{1,2})?$/

/**
 * La API responde los montos como string con dos decimales ("100.00"). La app trabaja en pesos
 * enteros: "100.00" → 100. Si vienen centavos ("99.50") o algo que no es un monto, FALLA en vez
 * de redondear: un monto mal redondeado es plata mal registrada.
 */
export function parseApiMoney(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new MoneyFormatError(value)
    return value
  }
  if (typeof value !== 'string' || !API_MONEY.test(value.trim())) throw new MoneyFormatError(value)
  const n = Number(value.trim())
  // "-0.00" → 0 (no -0).
  return n === 0 ? 0 : n
}
