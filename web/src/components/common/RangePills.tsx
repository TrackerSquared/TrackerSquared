import type { ReactNode } from "react";
import type { QueryRange } from "../../types/tracker";
import { rangePillClass } from "./rangePillStyles";

export interface RangePillOption<T extends string = QueryRange> {
  value: T;
  label: string;
  title: string;
}

interface RangePillsProps<T extends string> {
  presets: readonly RangePillOption<T>[];
  // null leaves every pill unselected, e.g. while a custom range is in use.
  value: T | null;
  onChange: (range: T) => void;
  // Extra controls inside the same pill bar, styled with rangePillClass.
  trailing?: ReactNode;
  // Greys the pills out and ignores clicks, e.g. while the choice doesn't apply.
  disabled?: boolean;
}

// The segmented 24h / 7d / 30d picker shown in page headers. Pages can add
// their own options, e.g. the Trackers page's "Current". Also used as the
// main option switcher in a page section, e.g. Analytics' Portfolio metric.
export function RangePills<T extends string>({ presets, value, onChange, trailing, disabled = false }: RangePillsProps<T>) {
  return (
    <div className="inline-flex flex-wrap items-center p-1 bg-muted/90 rounded-xl border border-line-strong shadow-2xs">
      {presets.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => {
              if (!isActive) onChange(opt.value);
            }}
            title={opt.title}
            aria-pressed={isActive}
            disabled={disabled}
            className={`${rangePillClass(isActive)} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {opt.label}
          </button>
        );
      })}
      {trailing}
    </div>
  );
}
