import { BUSINESS_UTC_OFFSET, MOVEMENT_TYPES } from '../constants/enums.js';
import { toCents, fromCents } from '../utils/money.js';
import { movementRef } from '../utils/refs.js';
import * as dashboardRepository from '../repositories/dashboard-repository.js';
import * as movementsService from './movements-service.js';
import * as movementsRepository from '../repositories/movements-repository.js';
import * as variantsRepository from '../repositories/variants-repository.js';
import { deliverySummary, withNames } from '../utils/pending-delivery.js';

// Límites de las listas de Inicio.
export const PENDING_SALES_LIMIT = 10;
export const RECENT_MOVEMENTS_LIMIT = 6;
export const LOW_STOCK_LIMIT = 5;
export const CURRENT_LIST_LIMIT = 5;

// Día calendario del negocio (Mendoza, UTC−3 fijo, sin horario de verano) en el instante `now`: "YYYY-MM-DD".
export function businessDay(now) {
  const offsetMs = Number(BUSINESS_UTC_OFFSET.slice(0, 3)) * 60 * 60 * 1000;
  return new Date(now.getTime() + offsetMs).toISOString().slice(0, 10);
}

// Ventanas móviles del selector de Inicio, en días calendario del negocio contando hoy.
export const PERIOD_DAYS = Object.freeze({ today: 1, week: 7, month: 30, quarter: 90, year: 365 });

// Rango UTC [fromUtc, toUtc) del período: desde las 00:00 de Mendoza del primer día hasta el fin de hoy.
export function resolvePeriodRange(period, now = new Date()) {
  const first = new Date(now.getTime() - (PERIOD_DAYS[period] - 1) * 24 * 60 * 60 * 1000);
  return movementsService.resolveDateRange(businessDay(first), businessDay(now));
}

// Bloque `period`. Lo que es solo del admin no se calcula para el vendedor.
async function periodSummary(businessId, { fromUtc, toUtc }, isAdmin) {
  const [salesTotal, money, costsPaid] = await Promise.all([
    dashboardRepository.countSalesBetween(businessId, fromUtc, toUtc),
    isAdmin ? dashboardRepository.sumCollectedBetween(businessId, fromUtc, toUtc) : null,
    isAdmin ? dashboardRepository.sumPurchasePaymentsBetween(businessId, fromUtc, toUtc) : null,
  ]);
  if (!isAdmin) return { salesTotal };
  // Con más reintegros que cobros, el neto es negativo.
  const collected = movementsService.signedMoney(toCents(money.collected) - toCents(money.refunded));
  return { salesTotal, collected, costsPaid };
}

// Lo del bloque `current` que es solo del admin: la foto a hoy de deuda, stock valorizado y faltantes.
async function currentAdminSummary(businessId) {
  const [purchaseDebt, stockValue, stockShortage] = await Promise.all([
    dashboardRepository.sumPurchaseDebt(businessId),
    dashboardRepository.sumStockValue(businessId),
    dashboardRepository.findStockShortage(businessId, CURRENT_LIST_LIMIT),
  ]);
  return { purchaseDebt, stockValue, stockShortage };
}

// `now` se inyecta para poder probar los límites del día (medianoche de Mendoza) sin depender del reloj.
// El vendedor siempre ve el día de hoy, pida el período que pida.
export async function getDashboard(businessId, now = new Date(), { period = 'today', isAdmin = false } = {}) {
  const day = businessDay(now);
  const { fromUtc, toUtc } = movementsService.resolveDateRange(day, day);

  const range = resolvePeriodRange(isAdmin ? period : 'today', now);

  const [sold, pendingCount, pendingRows, outOfStockCount, lowStock, recent, periodData, adminData] = await Promise.all([
    dashboardRepository.soldBetween(businessId, fromUtc, toUtc),
    dashboardRepository.countPending(businessId),
    dashboardRepository.findPending(businessId, PENDING_SALES_LIMIT),
    dashboardRepository.countOutOfStock(businessId),
    dashboardRepository.findLowStock(businessId, LOW_STOCK_LIMIT),
    // Con anulados (status=all), como el "Todos" del historial.
    movementsService.search(businessId, { status: 'all', page: 1, limit: RECENT_MOVEMENTS_LIMIT }),
    periodSummary(businessId, range, isAdmin),
    isAdmin ? currentAdminSummary(businessId) : {},
  ]);

  // Qué falta entregar en las ventas con encargos: dos consultas para todas las filas.
  const itemsBySale = await movementsRepository.findItemsByMovementIds(businessId, pendingRows.map((row) => row.id));
  const deliveries = new Map(
    pendingRows.map((row) => [row.id, deliverySummary(itemsBySale.get(row.id) ?? [], row.deliveryStatus)]),
  );
  const variantIds = [...deliveries.values()].flatMap(({ pending }) => pending.map((item) => item.variantId));
  const names = await variantsRepository.findDisplayNames([...new Set(variantIds)], businessId);

  const pendingSales = pendingRows.map((row) => ({
    id: row.id,
    ref: movementRef(MOVEMENT_TYPES.SALE, row.id),
    customerName: row.customerName,
    paymentStatus: row.paymentStatus,
    deliveryStatus: row.deliveryStatus,
    isBackorder: deliveries.get(row.id).isBackorder,
    pendingItems: withNames(deliveries.get(row.id).pending, names),
    balance: fromCents(toCents(row.total) - toCents(row.paidAmount)),
    createdAt: row.createdAt,
  }));

  return {
    soldToday: sold.sold,
    salesToday: sold.sales,
    pendingCount,
    pendingSales,
    outOfStockCount,
    lowStockCount: lowStock.total,
    lowStock: lowStock.items,
    recentMovements: recent.items,
    period: periodData,
    current: { pendingCount, pendingSales: pendingSales.slice(0, CURRENT_LIST_LIMIT), ...adminData },
  };
}
