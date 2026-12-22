const WORDMARK =
  'M0 0H34V89L0 122ZM140 0H192L54 142H2ZM218 0H609V35H218V107H609L574 142H183V35ZM236 53H550V88H236ZM631 0H752L718 35H665V142H631ZM772 0H823L754 71L823 142H771L702 71ZM842 0H914L1052 142H1000L894 35H877V106H946L982 142H842ZM1212 0H1265L1124 142H1072ZM1265 19V142H1231V106H1179L1213 71H1231V53Z'
const MONOGRAM =
  'M0 0H34V89L0 122ZM140 0H192L54 142H2ZM218 0H271L130 142H78ZM271 19V142H237V106H185L219 71H237V53Z'

/** Logo de Verda: horizontal, o el monograma VA para espacios chicos. Toma el color del texto. */
export function VerdaLogo({ variant = 'wordmark', className = '' }: { variant?: 'wordmark' | 'monogram'; className?: string }) {
  const mark = variant === 'monogram'
  return (
    <svg viewBox={mark ? '0 0 271 142' : '0 0 1265 142'} role="img" aria-label="Verda" fill="currentColor" className={className}>
      <path d={mark ? MONOGRAM : WORDMARK} />
    </svg>
  )
}
