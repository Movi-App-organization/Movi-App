import * as businessSettingsService from '../services/business-settings-service.js';

export async function getBusinessSettings(req, res) {
  res.status(200).json(await businessSettingsService.get(req.user.businessId));
}

export async function saveBusinessSettings(req, res) {
  res.status(200).json(await businessSettingsService.save(req.user.businessId, req.validated.body));
}
