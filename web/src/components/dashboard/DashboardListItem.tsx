import React, { memo } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Source, Tracker, TrackerStats } from "../../types/tracker";
import { useSourceSync } from "../../hooks/useSourceSync";
import { TrackerTags } from "../tracker/TrackerTags";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { TrackerWarningButton } from "../tracker/TrackerWarningButton";
import { sourceProblems } from "../../utils/sources";
import {
  bytesToString,
  formatBuffer,
  formatRatio,
  formatTimestamp,
  getTimestampTooltip,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { calculateEffectiveBuffer } from "../../utils/bonusConversion";
import { trackerPath } from "../../utils/trackers";

export interface DashboardListItemProps {
  tracker: Tracker;
  stats?: TrackerStats | null;
  sources: Source[];
  onSync?: () => void;
}

function areDashboardListItemPropsEqual(
  prev: DashboardListItemProps,
  next: DashboardListItemProps
): boolean {
  return (
    prev.tracker.id === next.tracker.id &&
    prev.tracker.name === next.tracker.name &&
    prev.tracker.url === next.tracker.url &&
    prev.tracker.is_active === next.tracker.is_active &&
    prev.tracker.last_sync === next.tracker.last_sync &&
    prev.tracker.last_group_event?.to_group === next.tracker.last_group_event?.to_group &&
    prev.stats === next.stats &&
    prev.sources === next.sources &&
    prev.onSync === next.onSync
  );
}

export const DashboardListItem = memo(function DashboardListItem({
  tracker,
  stats,
  sources,
  onSync,
}: DashboardListItemProps) {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const { canSync, isSyncing, feedback, sync } = useSourceSync(tracker.id, sources, onSync);
  const isSuccess = feedback === "Synced";
  const isFailure = feedback !== null && !isSuccess;

  const handleSync = (e: React.MouseEvent) => {
    e.stopPropagation();
    sync();
  };

  const uploadBytes = stats?.current.upload ?? null;
  const downloadBytes = stats?.current.download ?? null;
  const hasTraffic = uploadBytes != null && downloadBytes != null;
  const bufferBytes = hasTraffic ? uploadBytes! - downloadBytes! : null;

  const uploadConversion = tracker.definition?.bonus_conversion?.upload;
  const currentBP = stats?.current.bonus_points ?? null;
  const effectiveBuffer = calculateEffectiveBuffer(bufferBytes, currentBP, uploadConversion, {
    upload: uploadBytes,
    download: downloadBytes,
  });
  const displayBuffer = settings.combineBonusAndBuffer && effectiveBuffer != null
    ? effectiveBuffer
    : bufferBytes;

  const { ratio: ratioNum, text: ratioStr } = formatRatio(uploadBytes, downloadBytes);
  const ratioColor =
    ratioNum === null
      ? "text-slate-500 dark:text-slate-400"
      : ratioNum >= 1.0
      ? "text-emerald-600 dark:text-emerald-400 font-bold"
      : ratioNum >= 0.7
      ? "text-amber-600 dark:text-amber-400 font-bold"
      : "text-rose-600 dark:text-rose-400 font-bold";

  // Stale or failing sources: shown as a coloured strip on the left edge.
  const problems = sourceProblems(tracker.is_active, sources);
  const accent = problems.length > 0 ? PROBLEM_ACCENT[problems[0].status] : null;

  return (
    <article
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("a, button, input, select, textarea")) {
          navigate(trackerPath(tracker));
        }
      }}
      className="relative p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-[background-color] border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer group"
    >
      {accent && <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${accent.bar}`} />}

      {/* Left: Avatar, Name, Status */}
      <div className="flex items-center gap-3.5 min-w-0 md:w-64 lg:w-72 shrink-0">
        <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="sm" variant="blue" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link
              to={trackerPath(tracker)}
              className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xs"
            >
              {tracker.name}
            </Link>
          </div>
          {tracker.url ? (
            <div className="flex items-center gap-1.5 mt-0.5">
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition-colors truncate"
                title={tracker.url}
              >
                {tracker.url}
              </a>
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-xs inline-flex items-center shrink-0"
                title="Open website in new tab"
              >
                ↗
              </a>
            </div>
          ) : (
            <div className="text-xs text-slate-400 dark:text-slate-500 truncate mt-0.5">
              -
            </div>
          )}
          <TrackerTags tracker={tracker} sources={sources} className="mt-1.5" />
        </div>
      </div>

      {/* Center: Key Metrics in Row */}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 flex-1 text-center md:text-left">
        <div>
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Ratio
          </div>
          <div className={`text-sm ${ratioColor}`}>
            {ratioStr}
          </div>
        </div>

        <div>
          <div
            className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate"
            title="Buffer"
          >
            Buffer
          </div>
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {formatBuffer(displayBuffer, settings.unitSystem)}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate" title="Seed Size">
            Seed Size
          </div>
          <div
            className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate"
            title={stats?.current.seedsize != null ? bytesToString(stats.current.seedsize, settings.unitSystem) : "No seed size reported"}
          >
            {stats?.current.seedsize != null ? bytesToString(stats.current.seedsize, settings.unitSystem) : "—"}
          </div>
        </div>

        <div className="hidden sm:block">
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Last Synced
          </div>
          <div
            className="text-xs text-slate-500 dark:text-slate-400 truncate"
            title={stats ? getTimestampTooltip(tracker.last_sync, settings.timeFormat) : "Enable a data source in the tracker's settings to start collecting data"}
          >
            {stats ? formatTimestamp(tracker.last_sync, settings.timeFormat) : "No data yet"}
          </div>
        </div>
      </div>

      {/* Right: Quick actions */}
      <div className="flex items-center gap-2 justify-end shrink-0">
        {/* Fixed slot so the metrics don't shift when a tracker gains a warning. */}
        <span className="w-5 flex justify-center">
          <TrackerWarningButton tracker={tracker} sources={sources} align="right" />
        </span>
        <button
          type="button"
          onClick={handleSync}
          disabled={isSyncing || !canSync}
          title={
            feedback
              ?? (canSync ? "Sync tracker" : "No API or qui source enabled to sync")
          }
          className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed ${
            isSuccess
              ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
              : isFailure
              ? "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
              : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50"
          }`}
        >
          {isSuccess ? (
            <svg
              className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-in zoom-in-75 duration-150"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.5"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
          ) : (
            <svg
              className={`w-4 h-4 ${isSyncing ? "animate-spin text-blue-600" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
          )}
        </button>

        <Link
          to={trackerPath(tracker)}
          className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          title="View Details"
        >
          →
        </Link>
      </div>
    </article>
  );
}, areDashboardListItemPropsEqual);
