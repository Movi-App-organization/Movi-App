import type { StockInMovement, StockOutMovement } from '../../../types/movement-detail'
import { DataCard, DetailLayout, DetailSection, HeroCard, LinesTable, Mono, TimelineCard, TotalsFooter } from '../DetailPieces'
import type { FootRow, LineRow } from '../DetailPieces'
import { PurchaseCard } from '../PurchaseCard'
import type { Tone } from '../tone'
import { formatMoney } from '../../../utils/format'
import { signedUnits, userItem } from './shared'

const stockRange = (l: { stockBefore: number | null; stockAfter: number | null }) =>
  l.stockBefore === null || l.stockAfter === null ? '—' : `${l.stockBefore} → ${l.stockAfter}`

const amount = (n: number | null) => (n === null ? '—' : formatMoney(n))

/** "$ 1.000 → $ 1.200" si cambió; si no, solo el valor. */
const change = (before: number | null, after: number | null) =>
  before !== null && after !== null && before !== after ? `${formatMoney(before)} → ${formatMoney(after)}` : amount(after)

/** Como `change`, pero si no entra en la celda se parte en la flecha y nunca entre el "$" y el número. */
const splitChange = (before: number | null, after: number | null) =>
  before !== null && after !== null && before !== after ? (
    <>
      <span className="whitespace-nowrap">{formatMoney(before)} →</span> <span className="whitespace-nowrap">{formatMoney(after)}</span>
    </>
  ) : (
    <span className="whitespace-nowrap">{amount(after)}</span>
  )

type StockDetail = StockInMovement | StockOutMovement

/** Mercadería, cada adicional, el ajuste por unidad y el gasto real. Sin adicionales, solo el total. */
const costTotals = (d: StockInMovement): FootRow[] => [
  ...(d.extraCosts.length > 0
    ? [
        { label: 'Mercadería', value: amount(d.totalCost) },
        ...d.extraCosts.map((e) => ({ label: e.concept, value: formatMoney(e.amount) })),
        { label: 'Adicional por unidad', value: amount(d.extraPerUnit) },
      ]
    : []),
  { label: 'Total de la compra', value: amount(d.purchaseTotal), big: true },
]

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
        // En la compra el código va debajo del nombre, para que la tabla entre sin desplazarse.
        ...(d.type === 'stock_in'
          ? [
              <div key="n">
                <span className="block font-semibold">{l.name}</span>
                <span className="block whitespace-nowrap text-text-muted">
                  <Mono>{l.code}</Mono>
                </span>
              </div>,
            ]
          : [<span key="n" className="font-semibold">{l.name}</span>, <Mono key="c">{l.code}</Mono>]),
        <span key="q" className={`font-bold ${color}`}>{qty}</span>,
        d.type === 'stock_in' && l.stockBefore !== null && l.stockAfter !== null ? (
          <div key="s">
            <span className="whitespace-nowrap">{l.stockBefore} →</span> <span className="whitespace-nowrap">{l.stockAfter}</span>
          </div>
        ) : (
          stockRange(l)
        ),
        ...(costs
          ? [
              <div key="f">
                {splitChange(costs.costBefore, costs.finalCost)}
                <span className="block whitespace-nowrap text-[12px] text-text-muted">Compra {amount(costs.unitCost)}</span>
              </div>,
              <span key="t" className="whitespace-nowrap">{amount(costs.finalSubtotal)}</span>,
              <div key="p">{splitChange(costs.priceBefore, costs.priceAfter)}</div>,
            ]
          : []),
      ],
      title: l.name,
      meta: costs
        ? `${l.code} · stock ${stockRange(l)} · compra ${amount(costs.unitCost)} · costo final ${change(costs.costBefore, costs.finalCost)} · total ${amount(costs.finalSubtotal)}`
        : `${l.code} · stock ${stockRange(l)}`,
      right: <span className={color}>{qty}</span>,
    }
  })
  const reason = d.type === 'stock_out' || d.reason ? [{ label: 'Motivo', value: d.reason }] : []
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
        <>
          <DetailSection title="Productos">
            <LinesTable
              compact={d.type === 'stock_in'}
              columns={[
                { header: 'Producto' },
                ...(d.type === 'stock_in' ? [] : [{ header: 'Código' }]),
                { header: 'Cant.', right: true },
                { header: 'Stock', right: true },
                ...(costLines
                  ? [
                      { header: 'Costo final', right: true },
                      { header: 'Total', right: true },
                      { header: 'Precio de venta', right: true },
                    ]
                  : []),
              ]}
              rows={rows}
            />
            <TotalsFooter
              rows={[
                { label: d.type === 'stock_in' ? 'Unidades' : 'Total', value: signedUnits(total), tone, big: true },
                ...(d.type === 'stock_in' && d.hasCosts ? costTotals(d) : []),
              ]}
            />
          </DetailSection>
          {d.type === 'stock_in' && d.hasCosts && (
            <PurchaseCard movementId={d.id} purchase={d.purchase} voided={d.status === 'voided'} />
          )}
        </>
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
  <StockContent detail={detail} sign={1} tone="success" heroLabel="Unidades compradas" />
)
export const StockOutContent = ({ detail }: { detail: StockOutMovement }) => (
  <StockContent detail={detail} sign={-1} tone="danger" heroLabel="Unidades descontadas" />
)
