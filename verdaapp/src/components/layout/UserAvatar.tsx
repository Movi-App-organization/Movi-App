import { User } from 'lucide-react'

/** Avatar con ícono de usuario (no iniciales). */
export function UserAvatar({ size = 36 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <User style={{ width: size * 0.55, height: size * 0.55 }} strokeWidth={2} />
    </span>
  )
}
