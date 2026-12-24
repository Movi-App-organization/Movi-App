import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { MovementType } from '../../types/dashboard'
import type { SalePaymentView, TimelineEntry } from '../../types/movement-detail'
import { Card } from '../../components/ui/Card'
import { methodLabel } from '../sales/new/saleMath'
import { formatMoney } from '../../utils/format'
import { formatDateTimeMendoza } from '../../utils/dateRange'
import { STRIKE, toneClass } from './tone'
import type { Tone } from './tone'

export const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[12.5px] text-ink-600">{children}</span>

/* ── Layout ─────────────────────────────────────────────── */

export function DetailLayout({ hero, main, aside }: { hero: ReactNode; main: ReactNode; aside: ReactNode }) {
  return (
    <div className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-start md:gap-6">
      {hero}
      <div className="flex min-w-0 flex-col gap-3.5 md:flex-[3_1_520px] md:gap-4">{main}</div>
      <aside className="flex min-w-0 flex-col gap-3.5 md:flex-[1_1_300px] md:gap-4">{aside}</aside>
    </div>
  )
}

/** Cuadro grande con el número principal (solo mobile). */
export function HeroCard({ label, value, tone, children }: { label: string; value: string; tone?: Tone; children?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-1 p-4 text-center md:hidden">
      <p className="text-[13px] text-text-muted">{label}</p>
      <p className={`text-[32px] font-extrabold tracking-[-0.02em] tabular-nums ${toneClass(tone)} ${STRIKE}`}>{value}</p>
      {children}
    </Card>
  )
}

/* ── Tablas ─────────────────────────────────────────────── */

export type Col = { header: string; right?: boolean }
export type LineRow = {
  key: string | number
  cells: ReactNode[]
  /** Fila mobile */
  title: string
  meta: string
  right: ReactNode
}

export function DetailSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <h2 className="px-3.5 pb-1 pt-3.5 text-[15px] font-bold text-text md:border-b md:border-ink-100 md:px-[18px] md:py-4 md:text-base">{title}</h2>
      {children}
    </Card>
  )
}

/** `compact`: menos margen y celdas que pueden partirse, para tablas anchas que tienen que entrar. */
export function LinesTable({ columns, rows, compact = false }: { columns: Col[]; rows: LineRow[]; compact?: boolean }) {
  const px = compact ? 'px-2 first:pl-4 last:pr-4' : 'px-4'
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.header}
                  className={`${compact ? 'align-bottom' : 'whitespace-nowrap'} border-b border-border bg-ink-50 ${px} py-3 text-caption font-semibold uppercase tracking-[0.04em] text-text-muted ${c.right ? 'text-right' : 'text-left'}`}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-ink-100 last:border-b-0">
                {r.cells.map((cell, i) => (
                  <td key={i} className={`${px} py-[13px] text-body-sm tabular-nums ${i > 0 && !compact ? 'whitespace-nowrap' : ''} ${columns[i]?.right ? 'text-right' : 'text-left'}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3.5 p-3.5 md:hidden">
        {rows.map((r) => (
          <div key={r.key} className="flex justify-between gap-2.5">
            <div className="flex min-w-0 flex-col gap-[3px]">
              <p className="text-body-sm font-semibold leading-[1.4] text-text">{r.title}</p>
              {r.meta && <p className="text-[12.5px] leading-[1.4] text-text-muted tabular-nums">{r.meta}</p>}
            </div>
            <p className="whitespace-nowrap text-body-sm font-bold tabular-nums">{r.right}</p>
          </div>
        ))}
      </div>
    </>
  )
}

export type FootRow = { label: string; value: string; tone?: Tone; big?: boolean }

export function TotalsFooter({ rows }: { rows: FootRow[] }) {
  return (
    <div className="mx-3.5 mb-3.5 flex flex-col gap-2.5 border-t border-ink-100 pt-3 text-body-sm md:m-0 md:items-end md:border-0 md:px-[18px] md:py-4">
      {rows.map((r, i) => (
        <div key={i} className="flex items-baseline justify-between md:justify-end md:gap-10">
          <span className={r.big ? 'font-bold text-text' : 'text-ink-600'}>{r.label}</span>
          <span
            className={`font-bold tabular-nums md:text-right ${r.big ? 'md:w-40 md:text-2xl md:font-extrabold' : 'md:w-[120px] md:font-normal'} ${toneClass(r.tone)} ${r.big ? STRIKE : ''}`}
          >
            {r.value}
          </span>
        </div>
      ))}
    </div>
  )
}

/* ── Tarjetas laterales ─────────────────────────────────── */

const ASIDE_CARD = 'p-3.5 md:p-[18px]'
const ASIDE_TITLE = 'mb-3 text-[15px] font-bold text-text'

export type DataItem = { label: string; value: ReactNode }

export function DataCard({ items }: { items: DataItem[] }) {
  return (
    <Card className={`order-2 md:order-1 ${ASIDE_CARD}`}>
      <h2 className={`${ASIDE_TITLE} hidden md:block`}>Datos</h2>
      <dl className="flex flex-col gap-3 text-body-sm leading-[1.4] md:gap-2.5">
        {items.map((d) => (
          <div key={d.label} className="flex justify-between gap-4">
            <dt className="flex-none text-text-muted">{d.label}</dt>
            <dd className="m-0 text-right font-semibold">{d.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

export const RefLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="font-mono font-semibold text-primary-700 hover:underline">
    {children}
  </Link>
)

export function PaymentsCard({ payments, balance, total }: { payments: SalePaymentView[]; balance: number; total: number }) {
  const paid = Math.max(0, total - balance)
  return (
    <Card className={`order-1 flex flex-col gap-3.5 md:order-2 md:gap-2.5 ${ASIDE_CARD}`}>
      <h2 className="text-[15px] font-bold text-text">Cobros</h2>
      {payments.length === 0 && <p className="text-body-sm text-text-muted">Todavía no hay cobros registrados.</p>}
      {payments.map((p) => (
        <div key={p.id} className="item-in flex justify-between gap-3 text-body-sm">
          <div>
            <p className="font-semibold leading-[1.4]">{methodLabel(p.method)}</p>
            <p className="text-[12.5px] leading-[1.4] text-text-muted tabular-nums">
              {formatDateTimeMendoza(p.at)} · {p.userName}
            </p>
          </div>
          <p className="font-bold tabular-nums">{formatMoney(p.amount)}</p>
        </div>
      ))}
      <div className="hidden justify-between border-t border-ink-100 pt-2.5 text-body-sm md:flex">
        <span className="text-ink-600">Cobrado</span>
        <span className="font-bold tabular-nums">{formatMoney(paid)}</span>
      </div>
      {balance > 0 && (
        <div className="flex justify-between border-t border-ink-100 pt-3 text-body-sm md:border-0 md:pt-0">
          <span className="text-ink-600">Saldo pendiente</span>
          <span className="font-bold text-warning-700 tabular-nums">{formatMoney(balance)}</span>
        </div>
      )}
    </Card>
  )
}

const DOT: Record<MovementType, string> = {
  sale: 'bg-primary-600',
  return: 'bg-violet-700',
  stock_in: 'bg-success-700',
  stock_out: 'bg-danger-700',
  product_edit: 'bg-ink-600',
  product_create: 'bg-cyan-700',
}
const KIND_DOT: Record<Exclude<TimelineEntry['kind'], 'created'>, string> = {
  payment: 'bg-primary-600',
  purchase_payment: 'bg-primary-600',
  delivered: 'bg-success-700',
  voided: 'bg-warning-500',
  restored: 'bg-success-700',
}

export function TimelineCard({ type, entries }: { type: MovementType; entries: TimelineEntry[] }) {
  return (
    <Card className={`order-3 ${ASIDE_CARD}`}>
      <h2 className={ASIDE_TITLE}>Registro</h2>
      <ol className="m-0 flex list-none flex-col gap-3.5 p-0 text-[13.5px] leading-[1.5] md:gap-3">
        {entries.map((e) => (
          <li key={e.id} className="item-in flex gap-2.5">
            <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${e.kind === 'created' ? DOT[type] : KIND_DOT[e.kind]}`} aria-hidden />
            <span>
              <strong className="font-semibold">{e.title}</strong>
              <br />
              <span className="text-text-muted tabular-nums">
                {e.userName} · {formatDateTimeMendoza(e.at)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}
