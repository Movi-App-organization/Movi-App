import type { CSSProperties, ReactNode } from 'react'

type TagName = 'div' | 'section' | 'nav' | 'header' | 'main'

/** Entrada en cascada: fade + translateY, 40 ms entre bloques (`index`). */
export function Reveal({
  index = 0,
  as: Tag = 'div',
  className = '',
  children,
  style,
  ...rest
}: {
  index?: number
  as?: TagName
  className?: string
  children: ReactNode
  'aria-label'?: string
  'aria-labelledby'?: string
  style?: CSSProperties
}) {
  return (
    <Tag
      className={`reveal ${className}`}
      style={{ ...style, '--i': index } as CSSProperties}
      {...rest}
    >
      {children}
    </Tag>
  )
}
