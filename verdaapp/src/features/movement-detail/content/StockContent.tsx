import type { StockInMovement, StockOutMovement } from '../../../types/movement-detail'
import { DataCard, DetailLayout, DetailSection, HeroCard, LinesTable, Mono, TimelineCard, TotalsFooter } from '../DetailPieces'
import type { LineRow } from '../DetailPieces'
import type { Tone } from '../tone'
import { formatMoney } from '../../../utils/format'
import { signedUnits, userItem } from './shared'

const stockRange = (l: { stockBefore: number | null; stockAfter: number | null }) =>
  l.stockBefore === null || l.stockAfter === null ? '—' : `${l.stockBefore} → ${l.stockAfter}`

const amount = (n: number | null) => (n === null ? '—' : formatMoney(n))

/** "$ 1.000 → $ 1.200" si cambió; si no, solo el valor. */
const change = (before: number | null, after: number | null) =>
  before !== null && after !== null && before !== after ? `${formatMoney(before)} → ${formatMoney(after)}` : amount(after)

type StockDetail = StockInMovement | StockOutMovement

function StockContent({ detail: d, sign, tone, heroLabel }: { detail: StockDetail; sign: 1 | -1; tone: Tone; heroLabel: string }) {
  const total = d.lines.reduce((a, l) => a + l.quantity, 0) * sign
  // Costos: solo en el ingreso, y solo si la API los manda (al vendedor, no).
  const costLines = d.type === 'stock_in' && d.hasCosts ? d.lines : null
  const rows: LineRow[] = d.lines.map((l, i) => {
    const costs = costLines?.[i]
    const qty = signedUnits(l.quantity * sign).replace(' u.', '')
    const color = tone === 'success' ? 'text-success-700' : 'text-danger-700'
    return {
      key: i,
      cells: [
        <span key="n" className="font-semibold">{l.name}</span>,
        <Mono key="c">{l.code}</Mono>,
        <span key="q" className={`font-bold ${color}`}>{qty}</span>,
        stockRange(l),
        ...(costs
          ? [change(costs.costBefore, costs.unitCost), amount(costs.subtotalCost), change(costs.priceBefore, costs.priceAfter)]
          : []),
      ],
      title: l.name,
      meta: costs
        ? `${l.code} · stock ${stockRange(l)} · costo ${change(costs.costBefore, costs.unitCost)} · subtotal ${amount(costs.subtotalCost)}`
        : `${l.code} · stock ${stockRange(l)}`,
      right: <span className={color}>{qty}</span>,
    }
  })
  const reason = d.type === 'stock_out' ? [{ label: 'Motivo', value: d.reason }] : []
  const counts =
    d.type === 'stock_in'
      ? [
          { label: 'Variantes', value: String(d.lines.length) },
          { label: 'Unidades', value: signedUnits(total).replace(' u.', '') },
        ]
      : []

  return (
    <DetailLayout
      hero={<HeroCard label={heroLabel} value={signedUnits(total)} tone={tone} />}
      main={
        <DetailSection title="Productos">
          <LinesTable
            columns={[
              { header: 'Producto' },
              { header: 'Código' },
              { header: 'Cant.', right: true },
              { header: 'Stock', right: true },
              ...(costLines
                ? [
                    { header: 'Costo', right: true },
                    { header: 'Subtotal', right: true },
                    { header: 'Precio de venta', right: true },
                  ]
                : []),
            ]}
            rows={rows}
          />
          <TotalsFooter
            rows={[
              { label: 'Total', value: signedUnits(total), tone, big: true },
              ...(d.type === 'stock_in' && d.hasCosts ? [{ label: 'Costo total', value: amount(d.totalCost), big: true }] : []),
            ]}
          />
        </DetailSection>
      }
      aside={
        <>
          <DataCard items={[...reason, ...counts, userItem(d)]} />
          <TimelineCard type={d.type} entries={d.timeline} />
        </>
      }
    />
  )
}

export const StockInContent = ({ detail }: { detail: StockInMovement }) => (
  <StockContent detail={detail} sign={1} tone="success" heroLabel="Unidades ingresadas" />
)
export const StockOutContent = ({ detail }: { detail: StockOutMovement }) => (
  <StockContent detail={detail} sign={-1} tone="danger" heroLabel="Unidades descontadas" />
)
