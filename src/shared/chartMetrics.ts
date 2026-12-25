import { roundQuantity } from './billing';
import type { MonthlyEarningsPoint } from './types';

export type ChartMetricMode = 'net' | 'hours';

export interface MonthlyMetricValues {
  total: number;
  paid: number;
  sent: number;
  draft: number;
  pending: number;
}

export function getMonthlyMetricValues(
  point: MonthlyEarningsPoint,
  mode: ChartMetricMode,
): MonthlyMetricValues {
  if (mode === 'net') {
    const pending = point.sentNetCents + point.draftNetCents;
    return {
      total: point.netEarningsCents,
      paid: point.paidNetCents,
      sent: point.sentNetCents,
      draft: point.draftNetCents,
      pending,
    };
  }

  const pending = roundQuantity(point.sentHours + point.draftHours);
  return {
    total: point.totalHours,
    paid: point.paidHours,
    sent: point.sentHours,
    draft: point.draftHours,
    pending,
  };
}

export function computeYoYDeltaPercent(
  currentValue: number | null,
  priorValue: number | null,
): number | null {
  if (currentValue === null || priorValue === null || priorValue <= 0) {
    return null;
  }
  return Math.round(((currentValue - priorValue) / priorValue) * 1000) / 10;
}

export function computeChartCeiling(values: readonly number[], mode: ChartMetricMode): number {
  const maxVal = values.reduce((acc, v) => (Number.isFinite(v) && v > acc ? v : acc), 0);

  if (mode === 'net') {
    const maxDollars = Math.max(maxVal / 100, 100);
    const step =
      maxDollars <= 1000
        ? 250
        : maxDollars <= 5000
          ? 1000
          : maxDollars <= 15000
            ? 2500
            : 5000;
    return Math.ceil(maxDollars / step) * step * 100;
  }

  const maxHours = Math.max(maxVal, 10);
  const step = maxHours <= 20 ? 5 : maxHours <= 60 ? 10 : maxHours <= 150 ? 20 : 50;
  return Math.ceil(maxHours / step) * step;
}
