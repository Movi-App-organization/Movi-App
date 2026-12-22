/** Check verde animado (aro con rebote + trazo que se dibuja). */
export function SuccessMark({ size = 40 }: { size?: number }) {
  return (
    <svg className="ring-in flex-none" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <circle cx="24" cy="24" r="22" fill="var(--color-success-700)" />
      <path
        className="chk-draw"
        d="M14 24.5l7 7 13-14"
        fill="none"
        stroke="var(--on-confirm)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
