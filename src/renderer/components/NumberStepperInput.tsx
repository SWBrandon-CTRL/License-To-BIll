import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { StepDirection } from '../../shared/numericStepper';

interface NumberStepperInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onStep: (direction: StepDirection) => void;
  min?: number | string;
  max?: number | string;
  placeholder?: string;
  disabled?: boolean;
  inputClassName?: string;
  upTitle: string;
  downTitle: string;
  upAriaLabel: string;
  downAriaLabel: string;
}

export const NumberStepperInput: React.FC<NumberStepperInputProps> = ({
  id,
  value,
  onChange,
  onStep,
  min,
  max,
  placeholder,
  disabled = false,
  inputClassName = '',
  upTitle,
  downTitle,
  upAriaLabel,
  downAriaLabel,
}) => {
  return (
    <div className="flex items-stretch gap-1">
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step="any"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            onStep(1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onStep(-1);
          }
        }}
        className={`tuxedo-input no-spinner min-w-0 flex-1 ${inputClassName}`}
      />
      {!disabled && (
        <div className="flex flex-col shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onStep(1)}
            className="flex-1 flex items-center justify-center px-1 rounded-t border border-silver/25 bg-obsidian-elevated text-silver hover:text-gold-light hover:border-gold/50 transition"
            title={upTitle}
            aria-label={upAriaLabel}
          >
            <ChevronUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onStep(-1)}
            className="flex-1 flex items-center justify-center px-1 rounded-b border border-t-0 border-silver/25 bg-obsidian-elevated text-silver hover:text-gold-light hover:border-gold/50 transition"
            title={downTitle}
            aria-label={downAriaLabel}
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};
