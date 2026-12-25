import React, { useId, useState } from 'react';
import { formatCad, formatHours } from '../../shared/billing';
import {
  computeChartCeiling,
  computeYoYDeltaPercent,
  getMonthlyMetricValues,
  type ChartMetricMode,
} from '../../shared/chartMetrics';
import type { Agency, MonthlyEarningsPoint, MonthlyTargetsInput } from '../../shared/types';
import { MonthlyTargetsPopover } from './MonthlyTargetsPopover';

interface MonthlyChartProps {
  series: MonthlyEarningsPoint[];
  priorYearSeries?: MonthlyEarningsPoint[];
  hasPriorYearData?: boolean;
  agencies?: Agency[];
  selectedAgencyId?: number | null;
  onChangeAgencyId?: (agencyId: number | null) => void;
  year: number;
  currentYear: number;
  currentMonth: number;
  monthlyNetTargetCents?: number | null;
  monthlyHoursTarget?: number | null;
  onSelectMonth?: (year: number, month: number) => void;
  onSaveTargets?: (targets: MonthlyTargetsInput) => Promise<void>;
}

interface MetricDescriptor {
  id: ChartMetricMode;
  label: string;
  titlePrefix: string;
  subtitle: string;
  formatValue: (value: number, compact: boolean) => string;
  formatAxisTick: (value: number) => string;
  formatTargetPill: (value: number) => string;
  getTargetValue: (netTargetCents: number | null, hoursTarget: number | null) => number | null;
}

function formatCompactHours(hours: number): string {
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${Number(hours.toFixed(1))}h`;
}

const METRIC_DESCRIPTORS: Record<ChartMetricMode, MetricDescriptor> = {
  net: {
    id: 'net',
    label: 'Net Earnings',
    titlePrefix: 'Monthly Net Earnings',
    subtitle:
      'Pre-tax practitioner share stacked by Paid vs. Pending — click any month to filter invoices',
    formatValue: (value, compact) =>
      compact ? formatCad(value).replace('.00', '') : formatCad(value),
    formatAxisTick: (value) => formatCad(Math.round(value)).replace('.00', ''),
    formatTargetPill: (value) => `Target ${formatCad(Math.round(value)).replace('.00', '')}`,
    getTargetValue: (netTargetCents) =>
      netTargetCents !== null && netTargetCents > 0 ? netTargetCents : null,
  },
  hours: {
    id: 'hours',
    label: 'Billable Hours',
    titlePrefix: 'Monthly Billable Hours',
    subtitle:
      'Billable hourly units stacked by Paid vs. Pending — click any month to filter invoices',
    formatValue: (value, compact) =>
      compact ? formatCompactHours(value) : `${formatHours(value)} hrs`,
    formatAxisTick: (value) => `${Number.isInteger(value) ? value : Number(value.toFixed(1))}h`,
    formatTargetPill: (value) =>
      `Target ${Number.isInteger(value) ? value : Number(value.toFixed(1))} hrs`,
    getTargetValue: (_netTargetCents, hoursTarget) =>
      hoursTarget !== null && hoursTarget > 0 ? hoursTarget : null,
  },
};

const METRIC_OPTIONS: MetricDescriptor[] = [
  METRIC_DESCRIPTORS.net,
  METRIC_DESCRIPTORS.hours,
];

function formatMetricValue(
  value: number | null,
  mode: ChartMetricMode,
  compact = false,
): string {
  if (value === null) return '—';
  return METRIC_DESCRIPTORS[mode].formatValue(value, compact);
}

function formatAxisTick(value: number, mode: ChartMetricMode): string {
  return METRIC_DESCRIPTORS[mode].formatAxisTick(value);
}

function formatTargetPill(value: number, mode: ChartMetricMode): string {
  return METRIC_DESCRIPTORS[mode].formatTargetPill(value);
}

export const MonthlyChart: React.FC<MonthlyChartProps> = ({
  series,
  priorYearSeries = [],
  hasPriorYearData = false,
  agencies = [],
  selectedAgencyId = null,
  onChangeAgencyId,
  year,
  currentYear,
  currentMonth,
  monthlyNetTargetCents = null,
  monthlyHoursTarget = null,
  onSelectMonth,
  onSaveTargets,
}) => {
  const chartUid = useId().replace(/:/g, '');
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('net');
  const [showYoY, setShowYoY] = useState<boolean>(true);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const descriptor = METRIC_DESCRIPTORS[metricMode];
  const yoyActive = hasPriorYearData && showYoY;
  const activeTargetValue = descriptor.getTargetValue(monthlyNetTargetCents, monthlyHoursTarget);

  const currentMetricSeries = series.map((point) => getMonthlyMetricValues(point, metricMode));
  const priorMetricSeries = series.map((point, idx) => {
    const prior = priorYearSeries[idx] ?? {
      ...point,
      netEarningsCents: 0,
      totalHours: 0,
      invoiceCount: 0,
      paidNetCents: 0,
      sentNetCents: 0,
      draftNetCents: 0,
      paidHours: 0,
      sentHours: 0,
      draftHours: 0,
    };
    return getMonthlyMetricValues(prior, metricMode);
  });

  const ceilingInputs: number[] = [];
  for (const item of currentMetricSeries) {
    if (item.total !== null && item.total > 0) ceilingInputs.push(item.total);
  }
  if (yoyActive) {
    for (const item of priorMetricSeries) {
      if (item.total !== null && item.total > 0) ceilingInputs.push(item.total);
    }
  }
  if (activeTargetValue !== null && activeTargetValue > 0) {
    ceilingInputs.push(activeTargetValue);
  }
  const ceiling = computeChartCeiling(ceilingInputs, metricMode);

  const hoveredIdx = hoveredMonth ? series.findIndex((p) => p.month === hoveredMonth) : -1;
  const hoveredPoint = hoveredIdx >= 0 ? series[hoveredIdx] : null;
  const hoveredCurrent = hoveredIdx >= 0 ? currentMetricSeries[hoveredIdx] : null;
  const hoveredPrior = hoveredIdx >= 0 ? priorMetricSeries[hoveredIdx] : null;
  const hoveredDelta =
    yoyActive && hoveredCurrent && hoveredPrior
      ? computeYoYDeltaPercent(hoveredCurrent.total, hoveredPrior.total)
      : null;

  const chartTitle = `${descriptor.titlePrefix} — ${year}`;
  const chartSubtitle = descriptor.subtitle;

  const chartHeight = 220;
  const chartTop = 24;
  const chartBottom = chartTop + chartHeight;
  const leftPad = 72;
  const rightPad = 16;
  const totalWidth = 760;
  const plotWidth = totalWidth - leftPad - rightPad;
  const slotWidth = plotWidth / 12;
  const mainBarWidth = yoyActive ? Math.min(24, slotWidth * 0.43) : Math.min(32, slotWidth * 0.56);
  const ghostBarWidth = Math.min(14, slotWidth * 0.25);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  const goldGradId = `${chartUid}-goldGrad`;
  const goldHoverId = `${chartUid}-goldHover`;
  const pendingPatternId = `${chartUid}-pendingStripe`;

  const targetY =
    activeTargetValue !== null && ceiling > 0
      ? chartBottom - (activeTargetValue / ceiling) * chartHeight
      : null;

  return (
    <div className="relative">
      {/* Header row: title + controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-ivory tracking-wide">{chartTitle}</h3>
          <p className="text-xs text-silver-muted mt-0.5">{chartSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Independent Chart Agency Filter */}
          {onChangeAgencyId && (
            <select
              aria-label="Filter chart by Agency"
              value={selectedAgencyId ?? ''}
              onChange={(e) => onChangeAgencyId(e.target.value ? Number(e.target.value) : null)}
              className="tuxedo-input w-auto max-w-[200px] py-1.5 text-[11px]"
            >
              <option value="">All Agencies</option>
              {agencies.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name}
                  {ag.isArchived ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          )}

          {/* Metric Segmented Toggle */}
          <div
            role="group"
            aria-label="Chart metric"
            className="inline-flex items-center rounded-lg border border-silver/20 bg-obsidian-recessed p-0.5"
          >
            {METRIC_OPTIONS.map((opt) => {
              const active = metricMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMetricMode(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'bg-gold text-gold-ink font-semibold shadow-sm'
                      : 'text-silver hover:text-ivory'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* YoY Toggle (only visible when prior-year data exists) */}
          {hasPriorYearData && (
            <button
              type="button"
              aria-pressed={showYoY}
              onClick={() => setShowYoY((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                showYoY
                  ? 'border-gold/50 bg-gold/15 text-gold-light'
                  : 'border-silver/20 bg-obsidian-recessed text-silver hover:text-ivory'
              }`}
              title={`Toggle ${year - 1} Year-over-Year ghost comparison bars`}
            >
              <span className="h-2.5 w-2.5 rounded-sm chart-yoy-swatch shrink-0" />
              YoY ({year - 1})
            </button>
          )}

          {/* Inline Monthly Targets Popover Trigger */}
          {onSaveTargets && (
            <MonthlyTargetsPopover
              idPrefix={chartUid}
              monthlyNetTargetCents={monthlyNetTargetCents}
              monthlyHoursTarget={monthlyHoursTarget}
              onSaveTargets={onSaveTargets}
            />
          )}
        </div>
      </div>

      {/* Sub-header strip: Fixed height so hover readout never causes layout jump */}
      <div className="min-h-[34px] flex flex-wrap items-center justify-between gap-2 mb-3">
        {hoveredPoint && hoveredCurrent ? (
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 rounded-lg border border-gold/30 bg-obsidian-recessed px-3.5 py-1.5 text-xs w-full">
            <span className="font-semibold text-gold-light uppercase tracking-wider">
              {hoveredPoint.label} {year}
            </span>

            {metricMode === 'net' && (
              <>
                <span className="text-silver-muted">
                  Total:{' '}
                  <strong className="font-num text-ivory">
                    {formatCad(hoveredPoint.netEarningsCents)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Paid:{' '}
                  <strong className="font-num text-positive">
                    {formatCad(hoveredPoint.paidNetCents)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Sent:{' '}
                  <strong className="font-num text-gold-light">
                    {formatCad(hoveredPoint.sentNetCents)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Draft:{' '}
                  <strong className="font-num text-silver">
                    {formatCad(hoveredPoint.draftNetCents)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Hours:{' '}
                  <strong className="font-num text-silver">
                    {formatHours(hoveredPoint.totalHours)}
                  </strong>
                </span>
              </>
            )}

            {metricMode === 'hours' && (
              <>
                <span className="text-silver-muted">
                  Total:{' '}
                  <strong className="font-num text-ivory">
                    {formatHours(hoveredPoint.totalHours)} hrs
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Paid:{' '}
                  <strong className="font-num text-positive">
                    {formatHours(hoveredPoint.paidHours)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Sent:{' '}
                  <strong className="font-num text-gold-light">
                    {formatHours(hoveredPoint.sentHours)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Draft:{' '}
                  <strong className="font-num text-silver">
                    {formatHours(hoveredPoint.draftHours)}
                  </strong>
                </span>
                <span className="text-silver-muted">
                  Net:{' '}
                  <strong className="font-num text-silver">
                    {formatCad(hoveredPoint.netEarningsCents)}
                  </strong>
                </span>
              </>
            )}

            {yoyActive && hoveredPrior && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-silver-muted">
                <span>{year - 1}:</span>
                <strong className="font-num text-silver">
                  {formatMetricValue(hoveredPrior.total, metricMode)}
                </strong>
                {hoveredDelta !== null && (
                  <span
                    className={`font-num font-semibold ${
                      hoveredDelta > 0
                        ? 'text-positive'
                        : hoveredDelta < 0
                          ? 'text-danger'
                          : 'text-silver'
                    }`}
                  >
                    ({hoveredDelta > 0 ? `+${hoveredDelta}%` : `${hoveredDelta}%`})
                  </span>
                )}
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-silver-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-gold" />
              Paid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm chart-pending-swatch" />
              Pending (Sent + Draft)
            </span>

            {yoyActive && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm chart-yoy-swatch" />
                Prior Year ({year - 1})
              </span>
            )}

            {activeTargetValue !== null && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0 chart-target-swatch" />
                {formatTargetPill(activeTargetValue, metricMode)}
              </span>
            )}

            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-silver/30 border border-silver/40" />
              No Activity
            </span>
          </div>
        )}
      </div>

      {/* Interactive SVG Bar Chart */}
      <svg
        viewBox={`0 0 ${totalWidth} ${chartBottom + 34}`}
        className="w-full h-auto select-none overflow-visible"
        role="img"
        aria-label={chartTitle}
      >
        <defs>
          <linearGradient id={goldGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--chart-bar-start)' }} />
            <stop offset="48%" style={{ stopColor: 'var(--chart-bar-mid)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--chart-bar-end)' }} />
          </linearGradient>
          <linearGradient id={goldHoverId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--chart-bar-hover-start)' }} />
            <stop offset="48%" style={{ stopColor: 'var(--chart-bar-hover-mid)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--chart-bar-hover-end)' }} />
          </linearGradient>
          <pattern
            id={pendingPatternId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="var(--chart-pending-stripe)"
              strokeWidth="2"
            />
          </pattern>
        </defs>

        {/* Horizontal gridlines & Y-axis labels */}
        {yTicks.map((ratio) => {
          const yPos = chartBottom - ratio * chartHeight;
          const tickVal = ceiling * ratio;
          return (
            <g key={ratio}>
              <line
                x1={leftPad}
                y1={yPos}
                x2={totalWidth - rightPad}
                y2={yPos}
                stroke={ratio === 0 ? 'var(--chart-baseline)' : 'var(--chart-grid)'}
                strokeDasharray={ratio === 0 ? undefined : '3 4'}
              />
              <text
                x={leftPad - 10}
                y={yPos + 4}
                textAnchor="end"
                className="fill-silver-muted text-[10px] font-num"
              >
                {formatAxisTick(tickVal, metricMode)}
              </text>
            </g>
          );
        })}

        {/* Monthly columns */}
        {series.map((point, idx) => {
          const centerX = leftPad + idx * slotWidth + slotWidth / 2;
          const isHovered = hoveredMonth === point.month;
          const isCurrent = year === currentYear && point.month === currentMonth;

          const currentMetrics = currentMetricSeries[idx];
          const priorMetrics = priorMetricSeries[idx];

          const totalVal = currentMetrics.total;
          const hasBarValue = totalVal !== null && totalVal > 0;
          const totalH = hasBarValue ? Math.max(4, (totalVal / ceiling) * chartHeight) : 2;
          const barY = chartBottom - totalH;

          const barX = yoyActive ? centerX - 4 : centerX - mainBarWidth / 2;
          const ghostX = barX - ghostBarWidth - 2;
          const labelCenterX = yoyActive ? barX + mainBarWidth / 2 : centerX;

          const priorVal = priorMetrics.total;
          const hasPriorBar = yoyActive && priorVal !== null && priorVal > 0;
          const priorH = hasPriorBar ? Math.max(3, (priorVal / ceiling) * chartHeight) : 0;
          const priorY = chartBottom - priorH;

          const paidVal = currentMetrics.paid;
          const pendingVal = currentMetrics.pending;
          const hasPaid = paidVal > 0;
          const hasPending = pendingVal > 0;

          let paidH = 0;
          let pendingH = 0;
          if (hasBarValue) {
            if (hasPaid && hasPending && totalVal > 0) {
              const rawPaidH = (paidVal / totalVal) * totalH;
              paidH = Math.max(2, Math.min(totalH - 2, rawPaidH));
              pendingH = totalH - paidH;
            } else if (hasPaid) {
              paidH = totalH;
            } else if (hasPending) {
              pendingH = totalH;
            }
          }

          const clipId = `${chartUid}-clip-${point.month}`;

          const handleActivateMonth = () => {
            onSelectMonth?.(year, point.month);
          };

          return (
            <g
              key={point.month}
              role="button"
              tabIndex={0}
              aria-label={`Filter invoices for ${point.label} ${year}`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setHoveredMonth(point.month)}
              onMouseLeave={() => setHoveredMonth(null)}
              onFocus={() => setHoveredMonth(point.month)}
              onBlur={() => setHoveredMonth(null)}
              onClick={handleActivateMonth}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleActivateMonth();
                }
              }}
            >
              <title>{`Click to view ${point.label} ${year} invoices`}</title>

              {/* Full-height hit target */}
              <rect
                x={leftPad + idx * slotWidth}
                y={chartTop}
                width={slotWidth}
                height={chartHeight + 28}
                fill="transparent"
              />

              {isHovered && (
                <rect
                  x={leftPad + idx * slotWidth + 3}
                  y={chartTop}
                  width={slotWidth - 6}
                  height={chartHeight}
                  rx={6}
                  fill="var(--chart-hover-bg)"
                />
              )}

              {/* YoY Ghost Bar (Prior Year) */}
              {hasPriorBar && (
                <rect
                  x={ghostX}
                  y={priorY}
                  width={ghostBarWidth}
                  height={priorH}
                  rx={3}
                  fill={isHovered ? 'var(--chart-yoy-hover-fill)' : 'var(--chart-yoy-fill)'}
                  stroke="var(--chart-yoy-stroke)"
                  strokeWidth={0.9}
                />
              )}

              {/* Main Current-Year Bar */}
              {!hasBarValue ? (
                <rect
                  x={barX}
                  y={chartBottom - 2}
                  width={mainBarWidth}
                  height={2}
                  rx={1}
                  fill="var(--chart-empty-bar)"
                />
              ) : hasPaid && !hasPending ? (
                <rect
                  x={barX}
                  y={barY}
                  width={mainBarWidth}
                  height={totalH}
                  rx={4}
                  fill={isHovered ? `url(#${goldHoverId})` : `url(#${goldGradId})`}
                  stroke="var(--chart-bar-stroke)"
                  strokeWidth={0.75}
                />
              ) : (
                <>
                  <defs>
                    <clipPath id={clipId}>
                      <rect x={barX} y={barY} width={mainBarWidth} height={totalH} rx={4} />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#${clipId})`}>
                    {paidH > 0 && (
                      <rect
                        x={barX}
                        y={chartBottom - paidH}
                        width={mainBarWidth}
                        height={paidH}
                        fill={isHovered ? `url(#${goldHoverId})` : `url(#${goldGradId})`}
                      />
                    )}
                    {pendingH > 0 && (
                      <>
                        <rect
                          x={barX}
                          y={barY}
                          width={mainBarWidth}
                          height={pendingH}
                          fill={
                            isHovered
                              ? 'var(--chart-pending-hover-fill)'
                              : 'var(--chart-pending-fill)'
                          }
                        />
                        <rect
                          x={barX}
                          y={barY}
                          width={mainBarWidth}
                          height={pendingH}
                          fill={`url(#${pendingPatternId})`}
                        />
                      </>
                    )}
                    {paidH > 0 && pendingH > 0 && (
                      <line
                        x1={barX}
                        y1={chartBottom - paidH}
                        x2={barX + mainBarWidth}
                        y2={chartBottom - paidH}
                        stroke="var(--chart-pending-stroke)"
                        strokeWidth={1}
                      />
                    )}
                  </g>
                  <rect
                    x={barX}
                    y={barY}
                    width={mainBarWidth}
                    height={totalH}
                    rx={4}
                    fill="none"
                    stroke="var(--chart-pending-stroke)"
                    strokeWidth={0.75}
                  />
                </>
              )}

              {/* Value label above bar */}
              {hasBarValue && (isHovered || totalH > 26) && (
                <text
                  x={labelCenterX}
                  y={barY - 6}
                  textAnchor="middle"
                  className={`text-[9.5px] font-num ${
                    isHovered ? 'fill-gold-light font-semibold' : 'fill-silver'
                  }`}
                >
                  {formatMetricValue(totalVal, metricMode, true)}
                </text>
              )}

              {/* X-axis month label */}
              <text
                x={centerX}
                y={chartBottom + 18}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  isCurrent
                    ? 'fill-gold-light font-semibold'
                    : isHovered
                      ? 'fill-ivory'
                      : 'fill-silver-muted'
                }`}
              >
                {point.label}
              </text>
            </g>
          );
        })}

        {/* Dashed Monthly Target Reference Line */}
        {targetY !== null && activeTargetValue !== null && (() => {
          const pillLabel = formatTargetPill(activeTargetValue, metricMode);
          const pillWidth = Math.max(76, pillLabel.length * 6.2 + 14);
          const pillX = totalWidth - rightPad - pillWidth;
          const pillY = Math.max(2, targetY - 19);
          return (
            <g className="pointer-events-none">
              <line
                x1={leftPad}
                y1={targetY}
                x2={totalWidth - rightPad}
                y2={targetY}
                stroke="var(--chart-target-line)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <rect
                x={pillX}
                y={pillY}
                width={pillWidth}
                height={16}
                rx={4}
                fill="var(--chart-target-bg)"
                stroke="var(--chart-target-border)"
                strokeWidth={0.9}
              />
              <text
                x={pillX + pillWidth / 2}
                y={pillY + 11.2}
                textAnchor="middle"
                className="text-[9.5px] font-num font-semibold"
                style={{ fill: 'var(--chart-target-text)' }}
              >
                {pillLabel}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
};
