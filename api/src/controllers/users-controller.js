import * as usersRepository from '../repositories/users-repository.js';

// Usuarios del negocio del token: { id, name }, para el filtro del historial.
export async function listUsers(req, res) {
  const users = await usersRepository.findByBusiness(req.user.businessId);
  res.status(200).json(users);
}
