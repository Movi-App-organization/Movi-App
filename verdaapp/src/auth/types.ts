export const ROLES = {
  ADMIN: 'admin',
  SELLER: 'seller',
} as const

export type Role = (typeof ROLES)[keyof typeof ROLES]

export type SessionUser = {
  id: number
  name: string
  email: string
}

export type SessionBusiness = {
  id: number
  slug: string
  name: string
}

export type Session = {
  user: SessionUser
  business: SessionBusiness
  role: Role
}

export type LoginResponse = Session & {
  token: string
  expiresIn: string
}
