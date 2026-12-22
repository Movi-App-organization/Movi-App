import type { LucideIcon } from 'lucide-react'

export function StockEmpty({
  icon: Icon,
  tone,
  title,
  description,
}: {
  icon: LucideIcon
  tone: 'success' | 'neutral'
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-[14px] border border-border bg-surface px-5 py-8 text-center md:gap-2 md:rounded-none md:border-0 md:px-6 md:py-11">
      <span
        className={`flex h-12 w-12 items-center justify-center rounded-[14px] md:h-[52px] md:w-[52px] ${
          tone === 'success' ? 'bg-success-50 text-success-700' : 'bg-ink-100 text-ink-700'
        }`}
      >
        <Icon className="h-6 w-6 md:h-[26px] md:w-[26px]" aria-hidden />
      </span>
      <p className="text-[14.5px] font-bold text-text md:text-[15px]">{title}</p>
      <p className="max-w-[260px] text-[13px] leading-snug text-text-muted md:max-w-[360px] md:text-[13.5px]">{description}</p>
    </div>
  )
}
