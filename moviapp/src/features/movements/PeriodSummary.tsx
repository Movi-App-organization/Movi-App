import { Card } from '../../components/ui/Card'
import type { MoneyFilter } from '../../types/movements'
import { formatMoney } from '../../utils/format'

const TITLES: Record<MoneyFilter, string> = { collected: 'Ingresos cobrados', purchasePaid: 'Costos pagados' }

export function PeriodSummary({ money, total }: { money: MoneyFilter; total: number }) {
  return (
    <Card className="flex flex-col gap-0.5 px-4 py-3">
      <p className="text-caption font-semibold text-text-muted">{TITLES[money]}</p>
      <p className="text-body font-bold text-text tabular-nums">{`Total del período: ${formatMoney(total)}`}</p>
      <p className="text-[12.5px] text-text-muted">La fecha de cada fila es la del movimiento, no la del cobro o el pago.</p>
    </Card>
  )
}
