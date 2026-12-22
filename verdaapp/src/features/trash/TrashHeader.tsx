import { SearchBox } from '../movements/SearchBox'

export function TrashHeader({ q, countLabel, onSearch }: { q: string; countLabel: string | null; onSearch: (q: string) => void }) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text md:text-[26px]">Papelera</h1>
        {countLabel && <p className="text-xs text-text-muted tabular-nums md:hidden">{countLabel}</p>}
        <p className="mt-1 hidden text-body-sm text-text-muted md:block">
          Movimientos anulados. Al recuperar uno, vuelve al historial y se vuelve a aplicar su efecto en el stock.
        </p>
      </div>
      <SearchBox
        id="papelera-q"
        label="Buscar en la papelera"
        placeholder="Número, producto o motivo"
        value={q}
        onChange={onSearch}
        className="md:w-[320px] md:max-w-full"
      />
    </header>
  )
}
