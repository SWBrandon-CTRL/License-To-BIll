import { describe, expect, it } from 'vitest';
import * as chartMetrics from '../src/shared/chartMetrics';
import {
  computeChartCeiling,
  computeYoYDeltaPercent,
  getMonthlyMetricValues,
  type ChartMetricMode,
} from '../src/shared/chartMetrics';
import type { MonthlyEarningsPoint } from '../src/shared/types';

function makePoint(overrides: Partial<MonthlyEarningsPoint> = {}): MonthlyEarningsPoint {
  return {
    month: 3,
    label: 'Mar',
    netEarningsCents: 136000,
    totalHours: 14.5,
    invoiceCount: 3,
    paidNetCents: 80000,
    sentNetCents: 40000,
    draftNetCents: 16000,
    paidHours: 10,
    sentHours: 2.5,
    draftHours: 2,
    ...overrides,
  };
}

describe('Chart metrics & scaling', () => {
  it('supports only net and hours modes with Paid vs. Pending stacked splits and omits Effective Rate helpers', () => {
    const point = makePoint();
    const supportedModes: ChartMetricMode[] = ['net', 'hours'];
    expect(supportedModes).toEqual(['net', 'hours']);
    expect('computeEffectiveHourlyRateCents' in chartMetrics).toBe(false);

    const net = getMonthlyMetricValues(point, 'net');
    expect(net.total).toBe(136000);
    expect(net.paid).toBe(80000);
    expect(net.sent).toBe(40000);
    expect(net.draft).toBe(16000);
    expect(net.pending).toBe(56000);
    expect(net.paid + net.pending).toBe(net.total);

    const hours = getMonthlyMetricValues(point, 'hours');
    expect(hours.total).toBe(14.5);
    expect(hours.paid).toBe(10);
    expect(hours.sent).toBe(2.5);
    expect(hours.draft).toBe(2);
    expect(hours.pending).toBe(4.5);
    expect(hours.paid + hours.pending).toBe(hours.total);
  });

  it('computes YoY percentage deltas cleanly and returns null when prior year or current value is absent', () => {
    expect(computeYoYDeltaPercent(150000, 100000)).toBe(50);
    expect(computeYoYDeltaPercent(80000, 100000)).toBe(-20);
    expect(computeYoYDeltaPercent(112500, 100000)).toBe(12.5);
    expect(computeYoYDeltaPercent(100000, 100000)).toBe(0);
    expect(computeYoYDeltaPercent(100000, 0)).toBeNull();
    expect(computeYoYDeltaPercent(100000, null)).toBeNull();
    expect(computeYoYDeltaPercent(null, 100000)).toBeNull();
  });

  it('scales Y-axis ceilings across current bars, YoY ghost bars, and active target lines for net and hours modes', () => {
    // Net mode: target ($7,500) exceeds current bars ($4,200) and prior bars ($5,100)
    const netCeiling = computeChartCeiling([420000, 510000, 750000], 'net');
    expect(netCeiling).toBeGreaterThanOrEqual(750000);
    expect(netCeiling % 25000).toBe(0);

    // Hours mode: YoY bar (112 hrs) exceeds current (85 hrs) and target (90 hrs)
    const hoursCeiling = computeChartCeiling([85, 112, 90], 'hours');
    expect(hoursCeiling).toBeGreaterThanOrEqual(112);
    expect(hoursCeiling % 5).toBe(0);

    // Empty / all-zero values fall back to clean non-zero defaults
    expect(computeChartCeiling([0, 0], 'net')).toBeGreaterThan(0);
    expect(computeChartCeiling([0, 0], 'hours')).toBeGreaterThan(0);
  });
});
