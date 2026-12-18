import { Link } from 'react-router'
import type { ProductCreateMovement, ProductEditMovement } from '../../../types/movement-detail'
import { formatMoney } from '../../../utils/format'
import { DataCard, DetailLayout, DetailSection, HeroCard, LinesTable, Mono, TimelineCard } from '../DetailPieces'
import { movementLink, productLink, userItem } from './shared'

export function ProductEditContent({ detail: d }: { detail: ProductEditMovement }) {
  const n = d.changes.length
  return (
    <DetailLayout
      hero={<HeroCard label={d.product.name} value={n === 1 ? '1 cambio' : `${n} cambios`} />}
      main={
        <DetailSection title="Cambios">
          <LinesTable
            columns={[{ header: 'Campo' }, { header: 'Antes' }, { header: 'Después' }]}
            rows={d.changes.map((c, i) => ({
              key: i,
              cells: [
                <span key="f" className="font-semibold">{c.field}</span>,
                <span key="b" className="text-text-muted">{c.before}</span>,
                <span key="a" className="font-semibold">{c.after}</span>,
              ],
              title: c.field,
              meta: `Antes: ${c.before}`,
              right: c.after,
            }))}
          />
        </DetailSection>
      }
      aside={
        <>
          <DataCard
            items={[
              { label: 'Producto', value: productLink(d.product.id, d.product.name) },
              { label: 'Motivo', value: d.reason },
              userItem(d),
            ]}
          />
          <TimelineCard type="product_edit" entries={d.timeline} />
        </>
      }
    />
  )
}

export function ProductCreateContent({ detail: d }: { detail: ProductCreateMovement }) {
  const n = d.variants.length
  // El stock inicial se carga dentro del mismo movimiento de alta (no hay un ingreso aparte).
  const initialUnits = d.variants.reduce((sum, v) => sum + v.initialStock, 0)
  return (
    <DetailLayout
      hero={<HeroCard label={d.product.name} value={n === 1 ? '1 variante' : `${n} variantes`} />}
      main={
        <DetailSection title="Variantes creadas">
          <LinesTable
            columns={[{ header: 'Variante' }, { header: 'Código' }, { header: 'Precio', right: true }, { header: 'Stock inicial', right: true }]}
            rows={d.variants.map((v, i) => ({
              key: i,
              cells: [<span key="n" className="font-semibold">{v.name}</span>, <Mono key="c">{v.code}</Mono>, formatMoney(v.price), v.initialStock],
              title: v.name,
              meta: `${v.code} · stock inicial ${v.initialStock}`,
              right: formatMoney(v.price),
            }))}
          />
        </DetailSection>
      }
      aside={
        <>
          <DataCard
            items={[
              { label: 'Producto', value: productLink(d.product.id, d.product.name) },
              { label: 'Categoría', value: d.category },
              { label: 'Atributos', value: d.attributes },
              {
                label: 'Stock',
                value: d.stockEntry ? (
                  <>
                    Entró con el ingreso{' '}
                    <Link to={movementLink(d.stockEntry.id)} className="font-mono font-semibold text-primary-700 hover:underline">
                      {d.stockEntry.ref}
                    </Link>
                  </>
                ) : initialUnits > 0 ? (
                  `Entró con el alta · ${initialUnits} u.`
                ) : (
                  'Sin stock inicial'
                ),
              },
              userItem(d),
            ]}
          />
          <TimelineCard type="product_create" entries={d.timeline} />
        </>
      }
    />
  )
}
