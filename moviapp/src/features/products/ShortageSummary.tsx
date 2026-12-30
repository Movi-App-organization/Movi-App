export function ShortageSummary({ shortageCount, products }: { shortageCount: number; products: number }) {
  const variants = `${shortageCount} ${shortageCount === 1 ? 'variante' : 'variantes'}`
  return (
    <p className="text-body-sm text-ink-600 tabular-nums">
      {`${variants} con falta de stock en ${products} ${products === 1 ? 'producto' : 'productos'}`}
    </p>
  )
}
