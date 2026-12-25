export type StepDirection = 1 | -1;

export interface StepPercentOptions {
  emptyBase?: number;
  step?: number;
  min?: number;
  max?: number;
}

export function stepPercentInput(
  raw: string,
  direction: StepDirection,
  options: StepPercentOptions = {},
): string {
  const { emptyBase = 0, step = 1, min = 0, max = 100 } = options;
  const fallbackBase = Number.isFinite(emptyBase) ? emptyBase : 0;
  const parsed = raw.trim() === '' ? Number.NaN : Number.parseFloat(raw);
  const base = Number.isFinite(parsed) ? parsed : fallbackBase;
  const stepped = Math.round((base + direction * step) * 1_000_000) / 1_000_000;
  const clamped = Math.min(max, Math.max(min, stepped));
  return String(clamped);
}

export interface StepDollarRateOptions {
  step?: number;
  min?: number;
}

export function stepDollarRateInput(
  raw: string,
  direction: StepDirection,
  options: StepDollarRateOptions = {},
): string {
  const { step = 5, min = 0 } = options;
  const parsed = raw.trim() === '' ? Number.NaN : Number.parseFloat(raw);
  const base = Number.isFinite(parsed) ? parsed : 0;
  const next = Math.max(min, Math.round((base + direction * step) * 100) / 100);
  return next.toFixed(2);
}
