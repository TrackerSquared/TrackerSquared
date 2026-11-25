import type { ReactNode } from "react";
import { toneStyle } from "../../utils/theme";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";
import { STATUS_CHIP, TONE_CHIP, TONE_ICON, type StatusTone } from "./tones";

const ICON_STATES = {
  good: "bg-success-soft text-success-fg border-success-line",
  warn: "bg-warning-soft text-warning-fg border-warning-line",
  bad: "bg-danger-soft text-danger-fg border-danger-line",
} as const;

interface HeroStatProps {
  label: string;
  // A plain icon, drawn at 16px.
  icon: ReactNode;
  // The metric's colour (see utils/metricColors): the bar, the icon tile and
  // the ring when it's on the chart.
  color: string;
  // Recolours the icon tile when the value is good or bad, e.g. ratio below 1.
  iconState?: keyof typeof ICON_STATES;
  value: ReactNode;
  // Colour classes for the value; the main text colour unless set.
  valueClassName?: string;
  // The change chip under the value.
  delta: ReactNode;
  prev: ReactNode;
  chart?: ChartSelection;
  // A tooltip on the label, saying how the figure is worked out.
  title?: string;
}

// One of the four big cards at the top of the tracker page.
export function HeroStat({ label, icon, color, iconState, value, valueClassName = "text-fg", delta, prev, chart, title }: HeroStatProps) {
  return (
    <div
      {...selectableProps(chart, label)}
      style={toneStyle(color)}
      className={`relative overflow-hidden bg-surface rounded-2xl border border-line shadow-xs p-5 pt-5.5 hover:shadow-md hover:border-line-emphasis transition-all duration-200 flex flex-col justify-between space-y-3 ${selectableClass(chart)}`}
    >
      <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-tone to-tone/60`} />
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-fg-subtle uppercase tracking-wider truncate" title={title}>{label}</span>
        <span
          className={`w-8 h-8 rounded-xl border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-4 [&>svg]:h-4 ${iconState ? ICON_STATES[iconState] : TONE_ICON}`}
        >
          {icon}
        </span>
      </div>

      <div>
        <div className={`text-2xl sm:text-3xl font-black tracking-tight ${valueClassName}`}>{value}</div>
        <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
          {delta}
          <span className="text-xs text-fg-subtle whitespace-nowrap">Prev: {prev}</span>
        </div>
      </div>
    </div>
  );
}

// The change chip for a hero card: in a status tone, or in the card's own
// colour when no tone is given.
export function HeroDelta({ tone, children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${tone ? STATUS_CHIP[tone] : TONE_CHIP}`}>{children}</span>;
}
