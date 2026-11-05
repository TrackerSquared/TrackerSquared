import type { ReactNode } from "react";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";

// Full class names so Tailwind can find them.
const ICON_TONES = {
  sky: "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-100/80 dark:border-sky-900/40",
  amber: "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-100/80 dark:border-amber-900/40",
  teal: "bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 border-teal-100/80 dark:border-teal-900/40",
  cyan: "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 border-cyan-100/80 dark:border-cyan-900/40",
  violet: "bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 border-violet-100/80 dark:border-violet-900/40",
  rose: "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-100/80 dark:border-rose-900/40",
  purple: "bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border-purple-100/80 dark:border-purple-900/40",
  fuchsia: "bg-fuchsia-50 dark:bg-fuchsia-950/50 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-100/80 dark:border-fuchsia-900/40",
} as const;

const CHIP_TONES = {
  sky: "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 ring-1 ring-sky-600/20 dark:ring-sky-500/30",
  amber: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30",
  teal: "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 ring-1 ring-teal-600/20 dark:ring-teal-500/30",
  cyan: "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-400 ring-1 ring-cyan-600/20 dark:ring-cyan-500/30",
  violet: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400 ring-1 ring-violet-600/20 dark:ring-violet-500/30",
  rose: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30",
  purple: "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 ring-1 ring-purple-600/20 dark:ring-purple-500/30",
  fuchsia: "bg-fuchsia-50 dark:bg-fuchsia-950/50 text-fuchsia-700 dark:text-fuchsia-400 ring-1 ring-fuchsia-600/20 dark:ring-fuchsia-500/30",
  emerald: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30",
  neutral: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
} as const;

export type MetricTone = keyof typeof ICON_TONES;
export type ChipTone = keyof typeof CHIP_TONES;

export interface MetricDelta {
  text: string;
  isPositive: boolean;
  isNegative: boolean;
}

interface MetricCardProps {
  label: string;
  // Tooltip on the label, e.g. a custom metric's raw key.
  labelTitle?: string;
  // A plain icon, drawn at 14px in a tile tinted by tone.
  icon: ReactNode;
  tone: MetricTone;
  value: ReactNode;
  valueTitle?: string;
  // The value at the start of the range. Left out, the card has no "Prev" line.
  prev?: ReactNode;
  prevTitle?: string;
  // The change over the range, shown as an arrow chip: up in the card's tone
  // (or upTone), down in rose.
  delta?: MetricDelta;
  upTone?: ChipTone;
  // Chips in place of the delta, for metrics that need their own.
  chips?: ReactNode;
  // Makes the card a toggle for its line on the history chart.
  chart?: ChartSelection;
}

// A small chip in one of the metric tones.
export function MetricChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${CHIP_TONES[tone]}`}>
      {children}
    </span>
  );
}

// One of the compact cards under the tracker page's hero metrics.
export function MetricCard({ label, labelTitle, icon, tone, value, valueTitle, prev, prevTitle, delta, upTone, chips, chart }: MetricCardProps) {
  const deltaTone: ChipTone = delta?.isPositive ? (upTone ?? tone) : delta?.isNegative ? "rose" : "neutral";
  return (
    <div
      {...selectableProps(chart, label)}
      className={`flex-1 min-w-0 bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5 ${selectableClass(chart, tone)}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-6 h-6 rounded-lg border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5 ${ICON_TONES[tone]}`}>
            {icon}
          </span>
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate" title={labelTitle}>
            {label}
          </span>
        </div>
        {chips ?? (delta && (
          <MetricChip tone={deltaTone}>
            {delta.isPositive && "↑"}
            {delta.isNegative && "↓"}
            {delta.text}
          </MetricChip>
        ))}
      </div>

      <div className="flex items-baseline justify-between gap-2 pl-0.5 min-w-0">
        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none truncate" title={valueTitle}>
          {value}
        </span>
        {prev !== undefined && (
          <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap" title={prevTitle}>
            Prev: {prev}
          </span>
        )}
      </div>
    </div>
  );
}
