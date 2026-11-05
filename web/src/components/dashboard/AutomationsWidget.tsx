import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getAutomations } from "../../api/automation";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { Automation } from "../../types/automation";
import { formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { TileMessage, TileSkeleton } from "./TileStates";
import { recentFirings } from "./automationFirings";
import type { WidgetProps } from "./types";

const SHOWN = 8;

const BOLT_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
  </svg>
);

// The automations that ran most recently, and on which tracker. The server
// keeps only the last run per automation and tracker, so a repeat replaces
// the earlier entry rather than adding another.
export function AutomationsWidget({ trackersWithStats }: WidgetProps) {
  const { settings } = useSettings();
  const { data, isLoading, error } = useQuery<Automation[]>("automations:all", () => getAutomations(), { staleTimeMs: 180_000 });

  const firings = useMemo(() => recentFirings(data ?? [], SHOWN), [data]);
  const trackers = useMemo(() => new Map(trackersWithStats.map(({ tracker }) => [tracker.id, tracker])), [trackersWithStats]);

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
      ) : firings.length === 0 ? (
        <TileMessage>
          {(data ?? []).length === 0 ? "No automations set up yet." : "None of your automations have run yet."}
        </TileMessage>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {firings.map(({ automation, trackerId, at }) => {
            const tracker = trackers.get(trackerId);
            return (
              <li key={`${automation.id}:${trackerId}`} className="flex items-center gap-3 px-4 py-2.5">
                <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{automation.name}</span>
                    {!automation.is_enabled && (
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        Off
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {tracker ? (
                      <Link to={trackerPath(tracker)} className="hover:underline">
                        {trackerLabel(tracker)}
                      </Link>
                    ) : (
                      `Tracker #${trackerId}`
                    )}
                    {" · "}
                    <span title={getTimestampTooltip(at, settings.timeFormat)}>{formatTimestamp(at, settings.timeFormat)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardTile>
  );
}
