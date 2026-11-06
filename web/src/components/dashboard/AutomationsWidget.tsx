import { queryKeys } from "../../api/queryKeys";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getAutomations } from "../../api/automation";
import { useQuery } from "../../hooks/useQuery";
import { useNow } from "../../hooks/useNow";
import { useSettings } from "../../context/SettingsContext";
import type { Automation } from "../../types/automation";
import type { Tracker } from "../../types/tracker";
import { formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { trackerLabel } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { FittedList } from "./FittedList";
import { StatCards, type Stat } from "./StatCards";
import { TileMessage, TileSkeleton } from "./TileStates";
import { compactAge } from "./attention";
import { automationStats, cooldownLeft, recentFirings, type Firing } from "./automationFirings";
import { showsStatCards } from "./widgetSize";
import type { WidgetProps } from "./types";

// Opens the automation's editor on the Automations page.
function automationPath(id: number): string {
  return `/automations?automation=${id}`;
}

const BOLT_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
  </svg>
);

// Whether the automation can fire again on this tracker: off, cooling down
// (and for how long), or ready. Nothing when it has no cooldown.
function CooldownChip({ firing, now }: { firing: Firing; now: number }) {
  const base = "shrink-0 whitespace-nowrap text-[10px] font-semibold px-1.5 py-0.5 rounded";
  if (!firing.automation.is_enabled) return <span className={`${base} bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400`}>Off</span>;
  const left = cooldownLeft(firing, now);
  if (left == null) return null;
  return left > 0 ? (
    <span className={`${base} bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300`} title="Cooling down on this tracker">
      Cooldown · {compactAge(left)}
    </span>
  ) : (
    <span className={`${base} bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300`} title="Can fire again on this tracker">
      Ready
    </span>
  );
}

// One run: the automation, the tracker and when, with whether it can fire
// again.
function FiringLine({ firing, tracker, now }: { firing: Firing; tracker?: Tracker; now: number }) {
  const { settings } = useSettings();
  const { automation, trackerId, at } = firing;
  const name = tracker ? trackerLabel(tracker) : `Tracker #${trackerId}`;
  const body = (
    <>
      <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title={automation.name}>
          {automation.name}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 truncate">
          {name} · <span title={getTimestampTooltip(at, settings.timeFormat)}>{formatTimestamp(at, settings.timeFormat)}</span>
        </div>
      </div>
      <CooldownChip firing={firing} now={now} />
    </>
  );
  return (
    <Link
      to={automationPath(automation.id)}
      title={`Open ${automation.name}`}
      className="flex items-center gap-3 min-w-0 w-full h-full overflow-hidden -mx-3.5 px-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
    >
      {body}
    </Link>
  );
}

// The automations that ran most recently, and on which tracker, one per row
// of height, each with whether it can fire again. The server keeps only the
// last run per automation and tracker, so a repeat replaces the earlier entry.
//
// Short tiles show the key figures instead: runs in the last day, the latest
// run, pairs cooling down, and how many automations are on.
export function AutomationsWidget({ trackersWithStats, size }: WidgetProps) {
  const { data, isLoading, error } = useQuery<Automation[]>(queryKeys.automations.list(), () => getAutomations(), { staleTimeMs: 180_000 });
  const firings = useMemo(() => recentFirings(data ?? []), [data]);
  // Ticks so cooldowns count down while the page is open.
  const now = useNow(60_000);
  const stats = useMemo(() => automationStats(data ?? [], firings, now), [data, firings, now]);
  const trackers = useMemo(() => new Map(trackersWithStats.map(({ tracker }) => [tracker.id, tracker])), [trackersWithStats]);

  const latest = firings[0];
  const latestTracker = latest && trackers.get(latest.trackerId);
  const figures: Stat[] = [
    { key: "lastDay", label: "Fired today", value: stats.firedLastDay, detail: "in the last 24h" },
    ...(latest
      ? [
          {
            key: "latest",
            label: "Latest",
            value: `${compactAge(now - latest.at.getTime())} ago`,
            detail: `${latest.automation.name}${latestTracker ? ` · ${trackerLabel(latestTracker)}` : ""}`,
            to: automationPath(latest.automation.id),
          },
        ]
      : []),
    { key: "cooling", label: "Cooling down", value: stats.coolingDown, detail: "automation and tracker pairs", tone: stats.coolingDown > 0 ? "warn" : "default" },
    { key: "enabled", label: "Enabled", value: `${stats.enabled}/${stats.total}`, detail: "automations", to: "/automations" },
  ];

  return (
    <DashboardTile
      title="Automations fired"
      icon={BOLT_ICON}
      iconClassName="text-amber-500 dark:text-amber-400"
      link={{ to: "/automations", label: "All" }}
      flush
    >
      {isLoading && !data ? (
        <TileSkeleton />
      ) : error ? (
        <TileMessage tone="error">Couldn't load automations.</TileMessage>
      ) : (data ?? []).length === 0 ? (
        <TileMessage>No automations set up yet.</TileMessage>
      ) : showsStatCards(size) ? (
        <StatCards stats={figures} w={size.w} />
      ) : firings.length === 0 ? (
        <TileMessage>None of your automations have run yet.</TileMessage>
      ) : (
        <FittedList
          items={firings}
          h={size.h}
          render={(firing) => (
            <FiringLine firing={firing} tracker={trackers.get(firing.trackerId)} now={now} />
          )}
        />
      )}
    </DashboardTile>
  );
}
