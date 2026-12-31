import { Banknote, ChartLine, Package, ShoppingBag } from 'lucide-react'

export type NotificationItem = { title: string; detail: string }

const ICONS = [ShoppingBag, ChartLine, Banknote, Package]

/** Los cuatro avisos, en el orden cada venta, ventas del día, deudas y stock. */
export function NotificationItems({ items }: { items: NotificationItem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map(({ title, detail }, i) => {
        const Icon = ICONS[i]
        return (
          <li key={title} className="flex items-start gap-3 text-left">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-control bg-primary-100 text-primary-700">
              <Icon className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-text">{title}</p>
              <p className="mt-0.5 text-[13px] leading-[1.45] text-text-muted">{detail}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
