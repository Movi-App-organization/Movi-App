/** Clases de un input/select del formulario (48 px en mobile, 42 px en desktop). */
export function inputClass(error?: boolean, extra = '') {
  return `h-12 w-full rounded-xl border bg-surface px-3.5 text-base text-text transition-[border-color,box-shadow,background-color] duration-fast placeholder:text-text-muted focus:outline-none md:h-[42px] md:rounded-control md:px-3 md:text-body-sm ${
    error
      ? 'border-danger-500 shadow-[0_0_0_3px_var(--color-danger-100)]'
      : 'border-border hover:border-primary-200 focus:border-primary-600 focus:shadow-[0_0_0_3px_var(--color-primary-100)]'
  } ${extra}`
}
