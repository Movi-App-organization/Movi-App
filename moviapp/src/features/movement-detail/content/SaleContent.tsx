import type { SaleLineView, SaleMovement } from '../../../types/movement-detail'
import { formatMoney } from '../../../utils/format'
import { formatDateTimeMendoza } from '../../../utils/dateRange'
import { DataCard, DetailLayout, DetailSection, HeroCard, LinesTable, Mono, PaymentsCard, TimelineCard, TotalsFooter } from '../DetailPieces'
import type { FootRow, LineRow } from '../DetailPieces'
import { RelatedLine } from '../RelatedLine'
import { STRIKE } from '../tone'
import { signedUnits, userItem } from './shared'

const deliveryOf = (l: SaleLineView) =>
  l.isDelivered ? { text: 'Entregado', cls: 'text-success-700' } : { text: l.isBackorder ? 'Por encargo' : 'Pendiente', cls: 'text-warning-700' }

function deliveryText(d: SaleMovement): string {
  if (d.deliveryStatus === 'delivered') return d.deliveredAt ? `Entregada · ${formatDateTimeMendoza(d.deliveredAt)}` : 'Entregada'
  const missing = d.lines.reduce((sum, l) => sum + (l.isDelivered ? 0 : l.quantity), 0)
  if (d.deliveryStatus === 'partial') return `Parcial · faltan ${missing} u.`
  return d.isBackorder ? `Por encargo · faltan ${missing} u.` : 'Pendiente de entrega'
}

export function SaleContent({ detail: d }: { detail: SaleMovement }) {
  // Con encargos, la tabla muestra qué se entregó de cada producto.
  const withDelivery = d.lines.some((l) => l.isBackorder)
  const withDiscount = !withDelivery || d.itemDiscounts > 0
  const rows: LineRow[] = d.lines.map((l, i) => {
    const disc =
      l.discountAmount > 0 ? (
        <span className="text-success-700">
          −{formatMoney(l.discountAmount)}
          {l.discountPercent !== null && ` (${l.discountPercent} %)`}
        </span>
      ) : (
        <span className="text-text-muted">—</span>
      )
    return {
      key: i,
      cells: [
        <span key="n" className="font-semibold">{l.name}</span>,
        <Mono key="c">{l.code}</Mono>,
        l.quantity,
        formatMoney(l.unitPrice),
        ...(withDiscount ? [disc] : []),
        ...(withDelivery
          ? [
              <span key="e" className={`font-semibold ${deliveryOf(l).cls}`}>
                {deliveryOf(l).text}
              </span>,
            ]
          : []),
        <span key="t" className="font-bold">{formatMoney(l.total)}</span>,
      ],
      title: l.name,
      meta: `${l.quantity} × ${formatMoney(l.unitPrice)}${l.discountAmount > 0 ? ` · desc. −${formatMoney(l.discountAmount)}` : ''}${withDelivery ? ` · ${deliveryOf(l).text}` : ''}`,
      right: formatMoney(l.total),
    }
  })

  const foot: FootRow[] = [{ label: 'Subtotal', value: formatMoney(d.subtotal) }]
  if (d.itemDiscounts > 0) foot.push({ label: 'Descuentos por ítem', value: `−${formatMoney(d.itemDiscounts)}`, tone: 'success' })
  if (d.generalDiscount > 0 || d.itemDiscounts === 0) {
    foot.push({
      label: d.itemDiscounts > 0 ? 'Descuento general' : 'Descuentos',
      value: d.generalDiscount > 0 ? `−${formatMoney(d.generalDiscount)}` : formatMoney(0),
      tone: d.generalDiscount > 0 ? 'success' : undefined,
    })
  }
  foot.push({ label: 'Total', value: formatMoney(d.total), big: true })

  return (
    <DetailLayout
      hero={
        <HeroCard label="Total" value={formatMoney(d.total)}>
          <RelatedLine detail={d} className="text-[13px]" />
        </HeroCard>
      }
      main={
        <DetailSection title="Productos">
          <LinesTable
            compact={withDelivery && withDiscount}
            columns={[
              { header: 'Producto' },
              { header: 'Código' },
              { header: 'Cant.', right: true },
              { header: 'Precio', right: true },
              ...(withDiscount ? [{ header: 'Desc.', right: true }] : []),
              ...(withDelivery ? [{ header: 'Entrega' }] : []),
              { header: 'Total', right: true },
            ]}
            rows={rows}
          />
          <TotalsFooter rows={foot} />
        </DetailSection>
      }
      aside={
        <>
          <DataCard
            items={[
              { label: 'Cliente', value: d.customerName },
              ...(d.customerPhone ? [{ label: 'Teléfono', value: d.customerPhone }] : []),
              { label: 'Entrega', value: deliveryText(d) },
              userItem(d),
              { label: 'Stock afectado', value: <span className={STRIKE}>{signedUnits(-d.unitsAffected)}</span> },
            ]}
          />
          <PaymentsCard payments={d.payments} balance={d.status === 'voided' ? 0 : d.balance} total={d.total} />
          <TimelineCard type="sale" entries={d.timeline} />
        </>
      }
    />
  )
}
