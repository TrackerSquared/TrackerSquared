import { useMemo } from "react";
import { Link } from "react-router-dom";
import { DATA_SOURCES, SOURCE_FILL_CLASSES, SOURCE_LABELS } from "../../utils/sources";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { DashboardTile } from "./DashboardTile";
import { FittedList } from "./FittedList";
import { StatCards, type Stat } from "./StatCards";
import { TileMessage } from "./TileStates";
import { ageFraction, compactAge, syncRows, syncStats, type SourceSync, type SyncRow } from "./attention";
import { showsStatCards } from "./widgetSize";
import type { WidgetProps } from "./types";

const SYNC_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
  </svg>
);

// Markers for sources with a problem. Full class names so Tailwind can find them.
const PROBLEM_MARK = {
  error: "bg-red-500 dark:bg-red-400",
  stale: "bg-yellow-400",
} as const;

// One bar per source, in its colour, filled by how old its data is against
// the oldest on the dashboard, so a longer bar is staler than a shorter one
// on any row. Stale or failing sources end in a yellow or red marker.
function SourceBars({ sources, maxAgeMs }: { sources: SourceSync[]; maxAgeMs: number }) {
  return (
    <span className="flex-1 min-w-0 flex flex-col justify-center gap-1 mx-1.5" aria-hidden>
      {sources.map((s) => {
        const problem = s.status === "error" || s.status === "stale" ? s.status : null;
        return (
          <span key={s.source} className="flex items-center gap-1">
            <span className="relative flex-1 h-1 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
              {s.ageMs != null && (
                <span
                  className={`absolute inset-y-0 left-0 rounded-full ${SOURCE_FILL_CLASSES[s.source]}`}
                  // A sliver even when brand new, so the source still shows.
                  style={{ width: `${Math.max(ageFraction(s.ageMs, maxAgeMs) * 100, 3)}%` }}
                />
              )}
            </span>
            <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${problem ? PROBLEM_MARK[problem] : ""}`} />
          </span>
        );
      })}
    </span>
  );
}

function sourceTitle(s: SourceSync): string {
  if (s.ageMs == null) return `${SOURCE_LABELS[s.source]}: no data yet`;
  return `${SOURCE_LABELS[s.source]}: ${compactAge(s.ageMs)} ago${s.status === "error" ? ", last sync failed" : s.status === "stale" ? ", stale" : ""}`;
}

// A tracker's sources as bars, with its status on the right.
function SyncRowLine({ row, maxAgeMs }: { row: SyncRow; maxAgeMs: number }) {
  const { tracker, sources, problems, newestAgeMs, state } = row;
  const status =
    state === "none" ? "No sources" : state === "waiting" && newestAgeMs == null ? "Waiting" : problems[0]?.shortMessage ?? null;
  const statusClass = state === "error" || state === "stale" ? PROBLEM_ACCENT[state].text : "text-slate-500 dark:text-slate-400";
  return (
    <Link
      to={problems.length ? `${trackerPath(tracker)}?edit=sources` : trackerPath(tracker)}
      className="flex items-center gap-2.5 min-w-0 w-full text-xs group"
      title={sources.map(sourceTitle).join("\n")}
    >
      <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="2xs" />
      <span className="w-11 shrink-0 font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:underline">{trackerLabel(tracker)}</span>
      <SourceBars sources={sources} maxAgeMs={maxAgeMs} />
      <span className={`w-24 shrink-0 text-right text-[11px] truncate ${status ? statusClass : "text-slate-500 dark:text-slate-400"}`}>
        {status ?? (newestAgeMs != null && `${compactAge(newestAgeMs)} ago`)}
      </span>
    </Link>
  );
}

// API, qui, Userscript in their colours, for the header when there's room.
function SourceLegend() {
  return (
    <span className="hidden @lg:inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
      {DATA_SOURCES.map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${SOURCE_FILL_CLASSES[s]}`} aria-hidden />
          {SOURCE_LABELS[s]}
        </span>
      ))}
    </span>
  );
}

// Sync status for every active tracker: problems first (failing, stale,
// waiting, no sources), then healthy trackers stalest first, each with its
// sources as bars in their colours, filling up towards stale. One tracker per
// row of height.
//
// Short tiles show the key figures instead: trackers out of date, synced in
// the last hour, userscripts heard from in the last day, and the stalest.
export function AttentionWidget({ trackersWithStats, size }: WidgetProps) {
  const rows = useMemo(() => syncRows(trackersWithStats), [trackersWithStats]);
  const stats = useMemo(() => syncStats(rows), [rows]);
  // Every bar is measured against the oldest data on the dashboard.
  const maxAgeMs = Math.max(0, ...rows.flatMap((r) => r.sources.map((s) => s.ageMs ?? 0)));
  const failing = rows.some((r) => r.state === "error");
  const worst: "error" | "stale" | undefined = stats.outOfDate === 0 ? undefined : failing ? "error" : "stale";
  const short = showsStatCards(size);

  const figures: Stat[] = [
    {
      key: "outOfDate",
      label: "Out of date",
      value: stats.outOfDate,
      detail: `of ${stats.active} active`,
      tone: stats.outOfDate === 0 ? "good" : failing ? "bad" : "warn",
      to: "/trackers?sort=health-desc",
      title: "Trackers with a stale or failing source",
    },
    { key: "lastHour", label: "Synced last hour", value: `${stats.syncedLastHour}/${stats.active}`, detail: "trackers with new data" },
    ...(stats.userscripts > 0
      ? [{ key: "userscripts", label: "Userscripts today", value: `${stats.userscriptsLastDay}/${stats.userscripts}`, detail: "sent data in 24h" }]
      : []),
    ...(stats.stalest
      ? [
          {
            key: "stalest",
            label: "Stalest",
            value: compactAge(stats.stalest.ageMs),
            detail: trackerLabel(stats.stalest.tracker),
            to: trackerPath(stats.stalest.tracker),
          },
        ]
      : []),
  ];

  const syncList =
    rows.length === 0 ? (
      <TileMessage>No active trackers.</TileMessage>
) : (
      <FittedList
        items={rows}
        h={size.h}
        render={(row) => <SyncRowLine row={row} maxAgeMs={maxAgeMs} />}
      />
    );

  return (
    <DashboardTile
      title="Sync status"
      icon={SYNC_ICON}
      iconClassName={worst ? PROBLEM_ACCENT[worst].icon : "text-emerald-600 dark:text-emerald-400"}
      badge={
        worst &&
        !short && (
          <span
            className={`min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-bold text-white dark:text-slate-950 ${PROBLEM_ACCENT[worst].fill}`}
          >
            {stats.outOfDate}
          </span>
        )
      }
      actions={!short && <SourceLegend />}
      link={{ to: "/datapoints", label: "Datapoints" }}
      flush
    >
      {short ? <StatCards stats={figures} w={size.w} /> : syncList}
    </DashboardTile>
  );
}
