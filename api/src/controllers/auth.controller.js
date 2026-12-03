import * as authService from '../services/auth.service.js';

export async function postLogin(req, res) {
  const result = await authService.login(req.validated.body);
  res.status(200).json(result);
}

export async function getMe(req, res) {
  const result = await authService.getSession(req.user.id, req.user.businessId);
  res.status(200).json(result);
}
