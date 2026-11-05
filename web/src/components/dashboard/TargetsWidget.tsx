import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getAllTargets } from "../../api/progression";
import { getTrackersWithStats, trackersWithStatsKey } from "../../api/tracker";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { TargetProgression, TrackerWithStats } from "../../types/tracker";
import { computeTargetProgress, formatTargetTitle, type ComputedTargetProgress } from "../../utils/targetEvaluation";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { DashboardTile } from "./DashboardTile";
import { TileMessage, TileSkeleton } from "./TileStates";

// Targets estimate how long is left from the last 30 days of upload, the same
// window the Targets page uses, whatever range the dashboard shows.
const ETA_RANGE = "1M";

const TARGET_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-3.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" />
  </svg>
);

interface Row {
  target: TargetProgression;
  tws?: TrackerWithStats;
  progress: ComputedTargetProgress;
}

// Targets still in progress, closest to done first, with a progress bar and
// the estimated time left.
export function TargetsWidget() {
  const { settings } = useSettings();
  const targetsQuery = useQuery<TargetProgression[]>("all_targets", () => getAllTargets(), { staleTimeMs: 180_000 });
  const statsQuery = useQuery<TrackerWithStats[]>(
    trackersWithStatsKey({ range: ETA_RANGE }),
    () => getTrackersWithStats({ range: ETA_RANGE }),
    { staleTimeMs: 180_000 }
  );

  const rows = useMemo<Row[]>(() => {
    const byId = new Map((statsQuery.data ?? []).map((tws) => [tws.tracker.id, tws]));
    return (targetsQuery.data ?? [])
      .filter((t) => !t.is_completed)
      .map((target) => {
        const tws = byId.get(target.tracker_id);
        return { target, tws, progress: computeTargetProgress(target, tws?.tracker, tws?.stats, settings.unitSystem) };
      })
      .sort((a, b) => b.progress.progressPct - a.progress.progressPct);
  }, [targetsQuery.data, statsQuery.data, settings.unitSystem]);

  const isLoading = (targetsQuery.isLoading && !targetsQuery.data) || (statsQuery.isLoading && !statsQuery.data);
  const error = targetsQuery.error ?? statsQuery.error;

  return (
    <DashboardTile
      title="Targets"
      icon={TARGET_ICON}
      badge={rows.length > 0 && <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{rows.length} active</span>}
      link={{ to: "/targets", label: "All" }}
      flush
    >
      {isLoading ? (
        <TileSkeleton />
      ) : error ? (
        <TileMessage tone="error">Couldn't load targets.</TileMessage>
      ) : rows.length === 0 ? (
        <TileMessage action={<Link to="/targets" className={SECONDARY_BUTTON_CLASS}>Set a target</Link>}>
          No targets in progress.
        </TileMessage>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map(({ target, tws, progress }) => {
            const tracker = tws?.tracker;
            const title = formatTargetTitle(target, tracker);
            const body = (
              <>
                <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title={title}>
                      {title}
                    </span>
                    <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
                      {progress.progressPct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-blue-500" style={{ width: `${progress.progressPct}%` }} />
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                    <span className="truncate">
                      {tracker ? trackerLabel(tracker) : `Tracker #${target.tracker_id}`} · {progress.metCount}/{progress.totalCount} met
                    </span>
                    {progress.etaText && (
                      <span
                        className="shrink-0"
                        title={progress.forecastType === "waiting" ? "Waiting on account age" : "Estimated from the last 30 days of upload"}
                      >
                        {progress.forecastType === "waiting" ? "Waiting" : "Est."} {progress.etaText}
                      </span>
                    )}
                  </div>
                </div>
              </>
            );
            return (
              <li key={target.id}>
                {tracker ? (
                  <Link to={trackerPath(tracker)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </DashboardTile>
  );
}
