import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { Tracker } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerWarningsList } from "../tracker/TrackerWarningsList";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { DashboardTile } from "./DashboardTile";
import { summariseFleetHealth } from "./attention";
import type { WidgetProps } from "./types";

const WARNING_ICON = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path
      fillRule="evenodd"
      d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"
      clipRule="evenodd"
    />
  </svg>
);

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

// Names as links, e.g. "ANT, RED", for the notes under the list.
function TrackerLinks({ trackers }: { trackers: Tracker[] }) {
  return (
    <>
      {trackers.map((t, i) => (
        <span key={t.id}>
          {i > 0 && ", "}
          <Link to={trackerPath(t)} className="font-semibold text-slate-700 dark:text-slate-200 hover:underline">
            {trackerLabel(t)}
          </Link>
        </span>
      ))}
    </>
  );
}

// Trackers with stale or failing sources, worst first. When all is well it
// says so, and how old the stalest tracker's data is.
export function AttentionWidget({ trackersWithStats }: WidgetProps) {
  const { settings } = useSettings();
  const health = useMemo(() => summariseFleetHealth(trackersWithStats), [trackersWithStats]);
  const { problems, waiting, noSources, activeCount, pausedCount, oldest } = health;
  const worst =
    problems.length === 0
      ? undefined
      : problems.some((e) => e.problems.some((p) => p.status === "error"))
      ? "error"
      : "stale";

  return (
    <DashboardTile
      title="Needs attention"
      icon={WARNING_ICON}
      iconClassName={worst ? PROBLEM_ACCENT[worst].icon : "text-slate-400 dark:text-slate-500"}
      badge={
        problems.length > 0 && (
          <span className={`min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-bold text-white dark:text-slate-950 ${PROBLEM_ACCENT[worst!].fill}`}>
            {problems.length}
          </span>
        )
      }
      link={{ to: "/trackers?sort=health-desc", label: "Trackers" }}
      flush
    >
      <div className="min-h-full flex flex-col">
        {problems.length > 0 ? (
          <TrackerWarningsList entries={problems} linkTrackers showNames detail="full" />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 px-4 py-6 text-center">
            <span className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
              </svg>
            </span>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {activeCount === 0 ? "No active trackers" : `All ${plural(activeCount, "active tracker")} are syncing`}
            </p>
            {oldest && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stalest:{" "}
                <Link to={trackerPath(oldest.tracker)} className="font-semibold text-slate-700 dark:text-slate-200 hover:underline">
                  {trackerLabel(oldest.tracker)}
                </Link>
                , last data{" "}
                <span title={getTimestampTooltip(oldest.lastSync, settings.timeFormat)}>
                  {formatTimestamp(oldest.lastSync, settings.timeFormat)}
                </span>
              </p>
            )}
          </div>
        )}

        {(waiting.length > 0 || noSources.length > 0 || pausedCount > 0) && (
          <div className="mt-auto px-3.5 py-2.5 space-y-0.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 text-[11px] text-slate-500 dark:text-slate-400">
            {waiting.length > 0 && (
              <p>
                Waiting for first sync: <TrackerLinks trackers={waiting} />
              </p>
            )}
            {noSources.length > 0 && (
              <p>
                No sources enabled: <TrackerLinks trackers={noSources} />
              </p>
            )}
            {pausedCount > 0 && <p>{plural(pausedCount, "tracker")} paused</p>}
          </div>
        )}
      </div>
    </DashboardTile>
  );
}
