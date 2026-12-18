import { BUSINESS_UTC_OFFSET, MOVEMENT_TYPES } from '../constants/enums.js';
import { toCents, fromCents } from '../utils/money.js';
import { movementRef } from '../utils/refs.js';
import * as dashboardRepository from '../repositories/dashboard-repository.js';
import * as movementsService from './movements-service.js';

// Límites de las listas de Inicio.
export const PENDING_SALES_LIMIT = 10;
export const RECENT_MOVEMENTS_LIMIT = 6;

// Día calendario del negocio (Mendoza, UTC−3 fijo, sin horario de verano) en el instante `now`: "YYYY-MM-DD".
export function businessDay(now) {
  const offsetMs = Number(BUSINESS_UTC_OFFSET.slice(0, 3)) * 60 * 60 * 1000;
  return new Date(now.getTime() + offsetMs).toISOString().slice(0, 10);
}

// `now` se inyecta para poder probar los límites del día (medianoche de Mendoza) sin depender del reloj.
export async function getDashboard(businessId, now = new Date()) {
  const day = businessDay(now);
  const { fromUtc, toUtc } = movementsService.resolveDateRange(day, day);

  const [sold, pendingCount, pendingRows, outOfStockCount, recent] = await Promise.all([
    dashboardRepository.soldBetween(businessId, fromUtc, toUtc),
    dashboardRepository.countPending(businessId),
    dashboardRepository.findPending(businessId, PENDING_SALES_LIMIT),
    dashboardRepository.countOutOfStock(businessId),
    // Con anulados (status=all), como el "Todos" del historial.
    movementsService.search(businessId, { status: 'all', page: 1, limit: RECENT_MOVEMENTS_LIMIT }),
  ]);

  return {
    soldToday: sold.sold,
    salesToday: sold.sales,
    pendingCount,
    pendingSales: pendingRows.map((row) => ({
      id: row.id,
      ref: movementRef(MOVEMENT_TYPES.SALE, row.id),
      customerName: row.customerName,
      paymentStatus: row.paymentStatus,
      deliveryStatus: row.deliveryStatus,
      balance: fromCents(toCents(row.total) - toCents(row.paidAmount)),
      createdAt: row.createdAt,
    })),
    outOfStockCount,
    recentMovements: recent.items,
  };
}
