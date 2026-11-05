import type { ReactNode } from "react";
import { selectableClass, selectableProps, type ChartSelection } from "./selectable";

// Full class names so Tailwind can find them.
const TONES = {
  emerald: {
    bar: "from-emerald-500 to-teal-400",
    icon: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50",
  },
  indigo: {
    bar: "from-indigo-500 to-blue-500",
    icon: "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50",
  },
  sky: {
    bar: "from-sky-500 to-cyan-400",
    icon: "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/50",
  },
  purple: {
    bar: "from-purple-500 to-pink-500",
    icon: "bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border-purple-100 dark:border-purple-900/50",
  },
} as const;

const ICON_STATES = {
  good: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50",
  warn: "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/50",
  bad: "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-900/50",
} as const;

interface HeroStatProps {
  label: string;
  // A plain icon, drawn at 16px.
  icon: ReactNode;
  tone: keyof typeof TONES;
  // Recolours the icon tile when the value is good or bad, e.g. ratio below 1.
  iconState?: keyof typeof ICON_STATES;
  value: ReactNode;
  // Colour classes for the value; dark slate unless set.
  valueClassName?: string;
  // The change chip under the value.
  delta: ReactNode;
  prev: ReactNode;
  chart?: ChartSelection;
}

// One of the four big cards at the top of the tracker page.
export function HeroStat({ label, icon, tone, iconState, value, valueClassName = "text-slate-900 dark:text-slate-100", delta, prev, chart }: HeroStatProps) {
  const style = TONES[tone];
  return (
    <div
      {...selectableProps(chart, label)}
      className={`relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 pt-5.5 hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 flex flex-col justify-between space-y-3 ${selectableClass(chart, tone)}`}
    >
      <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${style.bar}`} />
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate">{label}</span>
        <span
          className={`w-8 h-8 rounded-xl border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-4 [&>svg]:h-4 ${iconState ? ICON_STATES[iconState] : style.icon}`}
        >
          {icon}
        </span>
      </div>

      <div>
        <div className={`text-2xl sm:text-3xl font-black tracking-tight ${valueClassName}`}>{value}</div>
        <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
          {delta}
          <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">Prev: {prev}</span>
        </div>
      </div>
    </div>
  );
}

// Full class names so Tailwind can find them.
const DELTA_CHIPS = {
  emerald: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30",
  indigo: "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30",
  rose: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30",
  neutral: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
} as const;

// The change chip for a hero card.
export function HeroDelta({ tone, children }: { tone: keyof typeof DELTA_CHIPS; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${DELTA_CHIPS[tone]}`}>{children}</span>;
}
