import type { QueryRange } from "../../types/tracker";

export interface RangePillOption<T extends string = QueryRange> {
  value: T;
  label: string;
  title: string;
}

interface RangePillsProps<T extends string> {
  presets: readonly RangePillOption<T>[];
  value: T;
  onChange: (range: T) => void;
}

// The segmented 24h / 7d / 30d picker shown in page headers. Pages can add
// their own options, e.g. the Trackers page's "Current".
export function RangePills<T extends string>({ presets, value, onChange }: RangePillsProps<T>) {
  return (
    <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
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
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              isActive
                ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
