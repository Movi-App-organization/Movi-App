/** Placeholder de carga con shimmer de 1,4 s (ver styles/motion.css). */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />
}
