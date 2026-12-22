import type { ReturnMovement } from '../../../types/movement-detail'
import { formatMoney } from '../../../utils/format'
import { DataCard, DetailLayout, DetailSection, HeroCard, LinesTable, Mono, RefLink, TimelineCard, TotalsFooter } from '../DetailPieces'
import type { FootRow, LineRow } from '../DetailPieces'
import { RelatedLine } from '../RelatedLine'
import { entityLink, movementLink, signedMoney, userItem } from './shared'

const RESOLUTION = { exchange: 'Cambio por otro producto', refund: 'Devolución de dinero' } as const

export function ReturnContent({ detail: d }: { detail: ReturnMovement }) {
  const returnedRows: LineRow[] = d.returned.map((l, i) => {
    const good = l.condition === 'good'
    const state = good ? `Buen estado · +${l.quantity} al stock` : 'Dañado · no vuelve al stock'
    return {
      key: i,
      cells: [
        <span key="n" className="font-semibold">{l.name}</span>,
        <Mono key="c">{l.code}</Mono>,
        l.quantity,
        <span key="s" className={`font-semibold ${good ? 'text-success-700' : 'text-danger-700'}`}>{state}</span>,
        <span key="t" className="font-bold">{formatMoney(l.credit)}</span>,
      ],
      title: l.name,
      meta: `${l.quantity} u. · ${state}`,
      right: formatMoney(l.credit),
    }
  })

  const diff: FootRow = { label: 'Diferencia', value: signedMoney(d.difference), big: true }
  const returnedFoot: FootRow[] = d.replacement ? [] : [{ label: 'Crédito por lo devuelto', value: formatMoney(d.credit) }, diff]

  const replacementFoot: FootRow[] = [
    { label: 'Crédito por lo devuelto', value: formatMoney(d.credit) },
    { label: 'Reemplazo', value: formatMoney(d.replacementTotal) },
    ...(d.originalDiscount > 0 ? [{ label: 'Descuento heredado de lo devuelto', value: `−${formatMoney(d.originalDiscount)}`, tone: 'success' as const }] : []),
    diff,
  ]

  const hero =
    d.difference === 0
      ? { label: 'Sin diferencia', value: formatMoney(0) }
      : d.difference > 0
        ? { label: 'Diferencia cobrada', value: formatMoney(d.difference) }
        : { label: 'Reintegrado', value: signedMoney(d.difference) }

  return (
    <DetailLayout
      hero={
        <HeroCard label={hero.label} value={hero.value}>
          <RelatedLine detail={d} className="text-[13px]" />
        </HeroCard>
      }
      main={
        <>
          <DetailSection title="Devuelto">
            <LinesTable
              columns={[{ header: 'Producto' }, { header: 'Código' }, { header: 'Cant.', right: true }, { header: 'Estado' }, { header: 'Crédito', right: true }]}
              rows={returnedRows}
            />
            {returnedFoot.length > 0 && <TotalsFooter rows={returnedFoot} />}
          </DetailSection>
          {d.replacement && (
            <DetailSection
              title={
                <>
                  Reemplazo · venta <RefLink to={movementLink(d.replacement.sale.id)}>{d.replacement.sale.ref}</RefLink>
                </>
              }
            >
              <LinesTable
                columns={[{ header: 'Producto' }, { header: 'Código' }, { header: 'Cant.', right: true }, { header: 'Precio', right: true }, { header: 'Total', right: true }]}
                rows={d.replacement.lines.map((l, i) => ({
                  key: i,
                  cells: [
                    <span key="n" className="font-semibold">{l.name}</span>,
                    <Mono key="c">{l.code}</Mono>,
                    l.quantity,
                    formatMoney(l.unitPrice),
                    <span key="t" className="font-bold">{formatMoney(l.total)}</span>,
                  ],
                  title: l.name,
                  meta: `${l.quantity} × ${formatMoney(l.unitPrice)}`,
                  right: formatMoney(l.total),
                }))}
              />
              <TotalsFooter rows={replacementFoot} />
            </DetailSection>
          )}
        </>
      }
      aside={
        <>
          <DataCard
            items={[
              { label: 'Motivo', value: d.reason },
              { label: 'Resolución', value: RESOLUTION[d.resolution] },
              ...(d.replacement ? [{ label: 'Venta de reemplazo', value: entityLink(d.replacement.sale) }] : []),
              userItem(d),
              { label: 'Stock afectado', value: d.stockAffected },
            ]}
          />
          <TimelineCard type="return" entries={d.timeline} />
        </>
      }
    />
  )
}
