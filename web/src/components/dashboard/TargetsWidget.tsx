import { queryKeys } from "../../api/queryKeys";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getAllTargets } from "../../api/progression";
import { getTrackersWithStats } from "../../api/tracker";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { TargetProgression, TrackerWithStats } from "../../types/tracker";
import { computeTargetProgress, formatTargetTitle, type ComputedTargetProgress } from "../../utils/targetEvaluation";
import { trackerLabel } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { TileMessage, TileSkeleton } from "./TileStates";
import { FittedList } from "./FittedList";
import { atLeast, showsStatCards } from "./widgetSize";
import { StatCards, type Stat } from "./StatCards";
import { CriteriaChips } from "../targets/CriteriaChips";
import type { WidgetProps } from "./types";
import { buttonClass } from "../ui/buttonStyles";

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

// A row needs this much height for the line of tracker, criteria met and ETA.
const META_ROW_PX = 56;

function TargetLine({ row: { target, tws, progress }, rowPx, wide }: { row: Row; rowPx: number; wide: boolean }) {
  const tracker = tws?.tracker;
  const title = formatTargetTitle(target, tracker);
  const trackerName = tracker ? trackerLabel(tracker) : `Tracker #${target.tracker_id}`;
  const showMeta = rowPx >= META_ROW_PX;
  const eta = progress.etaText && (
    <span
      className="shrink-0"
      title={progress.forecastType === "waiting" ? "Waiting on account age" : "Estimated from the last 30 days of upload"}
    >
      {progress.forecastType === "waiting" ? "Waiting" : "Est."} {progress.etaText}
    </span>
  );
  const body = (
    <>
      <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title={title}>
            {title}
            {wide && <span className="ml-1.5 font-normal text-slate-400 dark:text-slate-500">{trackerName}</span>}
          </span>
          <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300">{progress.progressPct}%</span>
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${progress.progressPct}%` }} />
        </div>
        {showMeta && !wide && (
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
            <span className="truncate">
              {trackerName} · {progress.metCount}/{progress.totalCount} met
            </span>
            {eta}
          </div>
        )}
      </div>
      {wide && (
        <>
          {/* One line of requirement chips; whatever doesn't fit is cut off. */}
          <CriteriaChips items={progress.criteriaItems} className="w-2/5 shrink-0 overflow-hidden flex-nowrap" />
          <span className="w-20 shrink-0 text-right text-[11px] text-slate-400 dark:text-slate-500">{eta}</span>
        </>
      )}
    </>
  );
  return (
    <Link
      to={targetPath(target.id)}
      className="flex items-center gap-3 w-full h-full hover:bg-slate-50 dark:hover:bg-slate-800/60 -mx-3.5 px-3.5 transition-colors"
    >
      {body}
    </Link>
  );
}

// A target opened on the Targets page.
const targetPath = (id: number) => `/targets?target=${id}`;

// Targets still in progress, closest to done first: one per row of height,
// each with a progress bar, each opening that target. Rows with room add the
// tracker, criteria met and the estimated time left; from seven columns wide
// each row shows its requirement chips too.
//
// Short tiles show the key figures instead: targets in progress, the closest
// one, the soonest expected, and how many are done.
export function TargetsWidget({ size }: WidgetProps) {
  const { settings } = useSettings();
  const targetsQuery = useQuery<TargetProgression[]>(queryKeys.targets.list(), () => getAllTargets(), { staleTimeMs: 180_000 });
  const statsQuery = useQuery<TrackerWithStats[]>(
    queryKeys.trackers.withStats({ range: ETA_RANGE }),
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
  const completed = (targetsQuery.data ?? []).filter((t) => t.is_completed).length;
  const soonest = rows.reduce<Row | null>(
    (best, r) => (r.progress.etaDays != null && r.progress.etaDays > 0 && (!best || r.progress.etaDays < best.progress.etaDays!) ? r : best),
    null
  );
  const titleOf = (r: Row) => formatTargetTitle(r.target, r.tws?.tracker);
  const figures: Stat[] = [
    { key: "active", label: "In progress", value: rows.length, detail: `of ${rows.length + completed} targets`, to: "/targets" },
    ...(rows[0]
      ? [{ key: "closest", label: "Closest", value: `${rows[0].progress.progressPct}%`, detail: titleOf(rows[0]), to: targetPath(rows[0].target.id), tone: "good" as const }]
      : []),
    ...(soonest
      ? [{ key: "soonest", label: "Soonest", value: soonest.progress.etaText, detail: titleOf(soonest), to: targetPath(soonest.target.id) }]
      : []),
    { key: "done", label: "Completed", value: completed, to: "/targets?tab=completed" },
  ];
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
        <TileMessage action={<Link to="/targets" className={buttonClass("secondary")}>Set a target</Link>}>
          No targets in progress.
        </TileMessage>
      ) : showsStatCards(size) ? (
        <StatCards stats={figures} w={size.w} />
      ) : (
        <FittedList
          items={rows}
          h={size.h}
          render={(row, rowPx) => <TargetLine row={row} rowPx={rowPx} wide={atLeast(size, { w: 7 })} />}
        />
      )}
    </DashboardTile>
  );
}
