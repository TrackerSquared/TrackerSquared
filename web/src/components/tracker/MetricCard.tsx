import type { ReactNode } from "react";
import { toneStyle } from "../../utils/theme";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";
import { STATUS_CHIP, TONE_CHIP, TONE_ICON, type StatusTone } from "./tones";


interface MetricDelta {
  text: string;
  isPositive: boolean;
  isNegative: boolean;
}

interface MetricCardProps {
  label: string;
  // Tooltip on the label, e.g. a custom metric's raw key.
  labelTitle?: string;
  // A plain icon, drawn at 14px in a tile tinted with the card's colour.
  icon: ReactNode;
  // The metric's colour (see utils/metricColors).
  color: string;
  value: ReactNode;
  valueTitle?: string;
  // The value at the start of the range. Left out, the card has no "Prev" line.
  prev?: ReactNode;
  prevTitle?: string;
  // The change over the range, shown as an arrow chip: up in the card's colour
  // (or upTone), down in the danger colour.
  delta?: MetricDelta;
  upTone?: StatusTone;
  // Chips in place of the delta, for metrics that need their own.
  chips?: ReactNode;
  // Makes the card a toggle for its line on the history chart.
  chart?: ChartSelection;
}

// A small chip: in a status tone, or in a colour of its own (or the --tone
// around it) when no tone is given.
export function MetricChip({ tone, color, children }: { tone?: StatusTone; color?: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${tone ? STATUS_CHIP[tone] : TONE_CHIP}`}
      style={color ? toneStyle(color) : undefined}
    >
      {children}
    </span>
  );
}

// One of the compact cards under the tracker page's hero metrics.
export function MetricCard({ label, labelTitle, icon, color, value, valueTitle, prev, prevTitle, delta, upTone, chips, chart }: MetricCardProps) {
  const deltaTone: StatusTone | undefined = delta?.isPositive ? upTone : delta?.isNegative ? "danger" : "neutral";
  return (
    <div
      {...selectableProps(chart, label)}
      style={toneStyle(color)}
      className={`flex-1 min-w-0 bg-well hover:bg-raised border border-line hover:border-line-emphasis rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5 ${selectableClass(chart)}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-6 h-6 rounded-lg border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5 ${TONE_ICON}`}>
            {icon}
          </span>
          <span className="text-xs font-bold text-fg-muted uppercase tracking-wider truncate" title={labelTitle}>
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
        <span className="text-base sm:text-lg font-black text-fg tracking-tight leading-none truncate" title={valueTitle}>
          {value}
        </span>
        {prev !== undefined && (
          <span className="text-[11px] text-fg-subtle font-medium whitespace-nowrap" title={prevTitle}>
            Prev: {prev}
          </span>
        )}
      </div>
    </div>
  );
}
