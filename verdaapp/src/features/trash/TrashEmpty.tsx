/** "La papelera está vacía" con el tacho. */
export function TrashEmpty() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-border bg-surface px-5 py-12 text-center shadow-sh-1 md:gap-2.5 md:p-14">
      <svg viewBox="0 0 96 80" className="h-20 w-24 md:h-[100px] md:w-[120px]" fill="none" stroke="var(--color-primary-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M28 22h40l-4 46a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4z" fill="var(--color-primary-50)" />
        <path d="M22 22h52M40 22v-6h16v6M42 34v26M54 34v26" />
      </svg>
      <h2 className="text-[15px] font-bold text-text md:text-base">La papelera está vacía</h2>
      <p className="max-w-[260px] text-[13.5px] leading-[1.45] text-text-muted md:max-w-none md:text-body-sm">
        <span className="md:hidden">Cuando anules un movimiento, aparece acá.</span>
        <span className="hidden md:inline">Cuando anules un movimiento desde su detalle, aparece acá.</span>
      </p>
    </div>
  )
}
