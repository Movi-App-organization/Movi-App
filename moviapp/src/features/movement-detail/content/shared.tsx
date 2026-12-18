import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { roleLabel } from '../../../components/layout/userInfo'
import type { MovementDetail } from '../../../types/movement-detail'
import { formatMoney } from '../../../utils/format'
import { RefLink } from '../DetailPieces'
import type { DataItem } from '../DetailPieces'

export const userItem = (d: MovementDetail): DataItem => ({ label: 'Usuario', value: d.userRole ? `${d.userName} · ${roleLabel(d.userRole)}` : d.userName })

/** "+24 u." / "−2 u." */
export const signedUnits = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} u.`

/** "$ 0" · "$ 4.300" · "−$ 12.500" */
export const signedMoney = (n: number) => (n < 0 ? `−${formatMoney(-n)}` : formatMoney(n))

export const movementLink = (id: string | number) => `/movimientos/${id}`

export const entityLink = (e: { id: string | number; ref: string }): ReactNode => <RefLink to={movementLink(e.id)}>{e.ref}</RefLink>

export const productLink = (id: string | number, name: string): ReactNode => (
  <Link to={`/productos/${id}`} className="font-semibold text-primary-700 hover:underline">
    {name}
  </Link>
)
