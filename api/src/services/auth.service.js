import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import * as usersRepository from '../repositories/users.repository.js';
import * as businessesRepository from '../repositories/businesses.repository.js';

const PASSWORD_HASH_COST = 12;

// Hash fijo generado una sola vez: se compara contra él cuando el email no existe,
// para que bcrypt.compare tarde lo mismo y no delate si el usuario existe.
const DUMMY_HASH = bcrypt.hashSync('dummy-timing-guard', PASSWORD_HASH_COST);

export async function hashPassword(plain) {
  return bcrypt.hash(plain, PASSWORD_HASH_COST);
}

export async function login({ email, password, businessSlug }) {
  const invalidCredentials = () => AppError.unauthorized('Credenciales inválidas', 'INVALID_CREDENTIALS');

  const business = await businessesRepository.findBySlug(businessSlug);
  const user = await usersRepository.findByEmail(email);

  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!business || !user || !user.active || !passwordOk) {
    throw invalidCredentials();
  }

  const membership = await usersRepository.findMembership(user.id, business.id);
  if (!membership) {
    throw invalidCredentials();
  }

  const token = jwt.sign(
    { sub: user.id, businessId: business.id, role: membership.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN },
  );

  return {
    token,
    expiresIn: env.JWT_EXPIRES_IN,
    user: { id: user.id, name: user.name, email: user.email },
    business: { id: business.id, slug: business.slug, name: business.name },
    role: membership.role,
  };
}

export async function getSession(userId, businessId) {
  const user = await usersRepository.findById(userId);
  const business = await businessesRepository.findById(businessId);
  const membership = await usersRepository.findMembership(userId, businessId);

  if (!user || !business || !membership) {
    throw AppError.unauthorized();
  }

  return {
    user: { id: user.id, name: user.name, email: user.email },
    business: { id: business.id, slug: business.slug, name: business.name },
    role: membership.role,
  };
}
