import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { statCardCount } from "./widgetSize";

export interface Stat {
  key: string;
  label: string;
  value: ReactNode;
  // A line under the value, e.g. "of 11" or a name.
  detail?: ReactNode;
  tone?: "default" | "good" | "warn" | "bad";
  title?: string;
  to?: string;
  // For a card that opens something on the page, such as a drawer, instead.
  onClick?: () => void;
}

// Full class names so Tailwind can find them.
const TONE_VALUE: Record<NonNullable<Stat["tone"]>, string> = {
  default: "text-slate-900 dark:text-slate-100",
  good: "text-emerald-600 dark:text-emerald-400",
  warn: "text-yellow-600 dark:text-yellow-400",
  bad: "text-red-600 dark:text-red-400",
};

// The short form of a list widget: a row of key figures instead of a list too
// cramped to read. Shows as many as fit, most important first.
export function StatCards({ stats, w }: { stats: Stat[]; w: number }) {
  const shown = stats.slice(0, statCardCount(w, stats.length));
  return (
    <div className="grid h-full gap-2 p-3" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map((stat) => {
        const body = (
          <>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">{stat.label}</span>
            <span className={`text-xl font-black tracking-tight tabular-nums truncate ${TONE_VALUE[stat.tone ?? "default"]}`}>{stat.value}</span>
            {stat.detail && <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{stat.detail}</span>}
          </>
        );
        const className =
          "min-w-0 flex flex-col justify-center gap-0.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800";
        const interactive = `${className} hover:border-blue-300 dark:hover:border-blue-700 transition-colors`;
        return stat.to ? (
          <Link key={stat.key} to={stat.to} title={stat.title} className={interactive}>
            {body}
          </Link>
        ) : stat.onClick ? (
          <button key={stat.key} type="button" onClick={stat.onClick} title={stat.title} className={`${interactive} text-left cursor-pointer`}>
            {body}
          </button>
        ) : (
          <div key={stat.key} title={stat.title} className={className}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
