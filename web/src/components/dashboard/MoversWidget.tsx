import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSettings } from "../../context/SettingsContext";
import type { UnitSystemOption } from "../../types/settings";
import { formatDeltaBytes, formatDeltaNumber, formatDeltaRatio } from "../../utils/format";
import { rangeLabel } from "../../utils/ranges";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { TileMessage } from "./TileStates";
import { rankMovers, type MoverMetric } from "./movers";
import type { WidgetProps } from "./types";

const SHOWN = 5;

const METRICS: { value: MoverMetric; label: string; title: string }[] = [
  { value: "upload", label: "Up", title: "Upload" },
  { value: "buffer", label: "Buf", title: "Buffer" },
  { value: "bonus", label: "BP", title: "Bonus points" },
  { value: "ratio", label: "Ratio", title: "Ratio" },
];

const CHART_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" />
  </svg>
);

function formatChange(metric: MoverMetric, change: number, unitSystem: UnitSystemOption): string {
  if (metric === "ratio") return formatDeltaRatio(change).text;
  if (metric === "bonus") return formatDeltaNumber(Math.round(change)).text;
  return formatDeltaBytes(change, unitSystem).text;
}

// The trackers whose chosen metric changed most over the range, either way,
// with bars scaled to the biggest change.
export function MoversWidget({ trackersWithStats, range }: WidgetProps) {
  const { settings } = useSettings();
  const [metric, setMetric] = useState<MoverMetric>("upload");
  const movers = useMemo(() => rankMovers(trackersWithStats, metric, SHOWN), [trackersWithStats, metric]);
  const biggest = Math.abs(movers[0]?.change ?? 0);

  return (
    <DashboardTile
      title="Biggest movers"
      icon={CHART_ICON}
      iconClassName="text-emerald-600 dark:text-emerald-400"
      badge={<span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{rangeLabel(range)}</span>}
      actions={
        <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800" role="group" aria-label="Metric">
          {METRICS.map((m) => (
            <button
              key={m.value}
              type="button"
              title={m.title}
              aria-pressed={metric === m.value}
              onClick={() => setMetric(m.value)}
              className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                metric === m.value
                  ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      }
    >
      {movers.length === 0 ? (
        <TileMessage>Nothing changed in this range.</TileMessage>
      ) : (
        <ul className="space-y-2.5">
          {movers.map(({ tracker, change }) => {
            const rising = change > 0;
            return (
              <li key={tracker.id}>
                <Link to={trackerPath(tracker)} className="group flex items-center gap-2.5">
                  <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:underline">
                        {trackerLabel(tracker)}
                      </span>
                      <span
                        className={`shrink-0 font-bold tabular-nums ${
                          rising ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatChange(metric, change, settings.unitSystem)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${rising ? "bg-emerald-500" : "bg-rose-500"}`}
                        style={{ width: `${biggest > 0 ? Math.max(4, (Math.abs(change) / biggest) * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardTile>
  );
}
