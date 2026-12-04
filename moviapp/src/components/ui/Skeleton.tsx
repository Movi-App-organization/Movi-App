export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-control bg-ink-100 ${className}`}
      style={{ animationDuration: '1.4s' }}
      aria-hidden
    />
  )
}
