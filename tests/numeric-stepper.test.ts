import { describe, expect, it } from 'vitest';
import { stepDollarRateInput, stepPercentInput } from '../src/shared/numericStepper';

describe('numeric stepper helpers', () => {
  it('steps percentage inputs by 1% and clamps to 0–100', () => {
    expect(stepPercentInput('50', 1)).toBe('51');
    expect(stepPercentInput('50', -1)).toBe('49');
    expect(stepPercentInput('0', -1)).toBe('0');
    expect(stepPercentInput('100', 1)).toBe('100');
    expect(stepPercentInput('105', -1)).toBe('100');
    expect(stepPercentInput('-5', 1)).toBe('0');
  });

  it('starts blank percentage inputs from 0 by default or from an inherited default split', () => {
    // Blank Estimated Tax / CPP Set-Aside (%) steps cleanly from 0
    expect(stepPercentInput('', 1)).toBe('1');
    expect(stepPercentInput('   ', 1)).toBe('1');
    expect(stepPercentInput('', -1)).toBe('0');

    // Blank Split Override % steps cleanly from Agency Default Payout Split
    expect(stepPercentInput('', 1, { emptyBase: 50 })).toBe('51');
    expect(stepPercentInput('', -1, { emptyBase: 50 })).toBe('49');
    expect(stepPercentInput('  ', 1, { emptyBase: 52.5 })).toBe('53.5');
    expect(stepPercentInput('', 1, { emptyBase: 100 })).toBe('100');
    expect(stepPercentInput('', -1, { emptyBase: 0 })).toBe('0');
    expect(stepPercentInput('', 1, { emptyBase: Number.NaN })).toBe('1');
  });

  it('preserves decimal precision cleanly without floating-point drift when stepping percentages', () => {
    expect(stepPercentInput('52.5', 1)).toBe('53.5');
    expect(stepPercentInput('52.5', -1)).toBe('51.5');
    expect(stepPercentInput('14.975', 1)).toBe('15.975');
    expect(stepPercentInput('14.975', -1)).toBe('13.975');
    expect(stepPercentInput('2.3', -1)).toBe('1.3');
    expect(stepPercentInput('99.5', 1)).toBe('100');
    expect(stepPercentInput('0.5', -1)).toBe('0');
  });

  it('steps Client Rate ($) by $5.00, clamps to >= $0.00, formats to two decimals, and handles blank and decimal inputs', () => {
    expect(stepDollarRateInput('160', 1)).toBe('165.00');
    expect(stepDollarRateInput('160.00', -1)).toBe('155.00');
    expect(stepDollarRateInput('162.50', 1)).toBe('167.50');
    expect(stepDollarRateInput('162.50', -1)).toBe('157.50');
    expect(stepDollarRateInput('3.25', -1)).toBe('0.00');
    expect(stepDollarRateInput('0.00', -1)).toBe('0.00');
    expect(stepDollarRateInput('', 1)).toBe('5.00');
    expect(stepDollarRateInput('   ', -1)).toBe('0.00');
    expect(stepDollarRateInput('-10', 1)).toBe('0.00');
  });
});
