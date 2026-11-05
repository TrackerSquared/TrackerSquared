import { memo, type MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Source, Tracker, TrackerStats } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import { COLUMNS, type ColumnKey } from "./columns";
import { metricValue, type MetricColumn, type TrackersView } from "./metricValues";
import {
  bytesToString,
  formatBuffer,
  formatDeltaBytes,
  formatDeltaDuration,
  formatDeltaNumber,
  formatDeltaRatio,
  formatDetailedDuration,
  formatDuration,
  formatTimestamp,
  getTimestampTooltip,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { UserGroupBadge } from "../tracker/UserGroupBadge";
import { TrackerStatusOrb } from "../tracker/TrackerStatusOrb";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { TrackerWarningButton } from "../tracker/TrackerWarningButton";
import { hasServerSyncedSource } from "../../api/sources";
import { trackerHealth } from "../../utils/sources";
import { trackerPath } from "../../utils/trackers";
import { CheckIcon, SyncIcon, XIcon } from "../ui/icons";
import { TrackersRowMenu } from "./TrackersRowMenu";

// Clicks inside these are the control's, not the row's. The checkbox and
// actions cells count whole, so a near miss doesn't open the tracker.
const ROW_CONTROLS = "a, button, input, label, [data-row-control], [role='menu'], [role='dialog']";

const EMPTY_CLASS = "text-slate-400 dark:text-slate-500 text-xs";
const VALUE_CLASS = "text-slate-800 dark:text-slate-100";
const UP_CLASS = "text-emerald-600 dark:text-emerald-400";
const DOWN_CLASS = "text-amber-600 dark:text-amber-400";
const NEGATIVE_CLASS = "text-red-600 dark:text-red-400";

// Buffer is the one current value that's coloured: in credit or in debt.
function bufferClass(value: number): string {
  return value > 0 ? UP_CLASS : value < 0 ? NEGATIVE_CLASS : VALUE_CLASS;
}

// Columns where a rise is bad news, so their changes are coloured the other way round.
const HIGHER_IS_WORSE: ReadonlySet<MetricColumn> = new Set(["download", "snatched", "required_ratio"]);

const BYTES: ReadonlySet<MetricColumn> = new Set(["buffer", "seedsize", "upload", "download"]);
const RATIOS: ReadonlySet<MetricColumn> = new Set(["ratio", "required_ratio"]);

function isBelowRequired(ratio: number | null, required: number | null | undefined): boolean {
  return ratio != null && required != null && required > 0 && ratio < required;
}

// One cell's text and colour. Current values are neutral; changes are green
// when they're good news and amber when they're not.
function formatMetric(
  column: MetricColumn,
  value: number | null,
  view: TrackersView,
  unitSystem: UnitSystemOption
): { text: string; className: string; title?: string } {
  if (value == null) return { text: "—", className: EMPTY_CLASS };

  if (view === "current") {
    let text: string;
    let title: string | undefined;
    if (column === "buffer") text = formatBuffer(value, unitSystem);
    else if (BYTES.has(column)) text = bytesToString(value, unitSystem);
    else if (RATIOS.has(column)) text = Number.isFinite(value) ? value.toFixed(2) : "∞";
    else if (column === "avg_seedtime") {
      text = formatDuration(value);
      title = formatDetailedDuration(value);
    } else text = formatDeltaNumber(value).text.replace(/^\+/, "");
    return { text, className: column === "buffer" ? bufferClass(value) : VALUE_CLASS, title };
  }

  const delta = BYTES.has(column)
    ? formatDeltaBytes(value, unitSystem)
    : RATIOS.has(column)
    ? formatDeltaRatio(value)
    : column === "avg_seedtime"
    ? formatDeltaDuration(value)
    : formatDeltaNumber(value);
  if (delta.isZero) return { text: delta.text, className: EMPTY_CLASS };
  const good = delta.isPositive !== HIGHER_IS_WORSE.has(column);
  return { text: delta.text, className: good ? UP_CLASS : DOWN_CLASS };
}

interface TrackersTableRowProps {
  tracker: Tracker;
  stats: TrackerStats | null;
  sources: Source[];
  visibleColumns: Set<ColumnKey>;
  view: TrackersView;
  isSelected: boolean;
  isSyncing: boolean;
  syncFeedback: string | null;
  // The tracker's Pathways page, or null when it isn't in the dataset.
  pathwayPath: string | null;
  onToggleSelect: () => void;
  onSync: () => Promise<void>;
  onEditTracker: () => void;
  onDelete: () => void;
}

export const TrackersTableRow = memo(function TrackersTableRow({
  tracker,
  stats,
  sources,
  visibleColumns,
  view,
  isSelected,
  isSyncing,
  syncFeedback,
  pathwayPath,
  onToggleSelect,
  onSync,
  onEditTracker,
  onDelete,
}: TrackersTableRowProps) {
  const { settings } = useSettings();
  const canSync = hasServerSyncedSource(sources);
  const isSyncSuccess = syncFeedback === "Synced";
  const isSyncFailure = syncFeedback !== null && !isSyncSuccess;

  const navigate = useNavigate();
  const detailPath = trackerPath(tracker);

  // A click anywhere on the row opens the tracker, unless it was on one of
  // the row's own controls (or a menu portalled from them, whose clicks
  // still bubble here through React) or the user was selecting text.
  const handleRowClick = (e: MouseEvent<HTMLTableRowElement>) => {
    const target = e.target as Element;
    if (target.closest(ROW_CONTROLS)) return;
    if (window.getSelection()?.toString()) return;
    navigate(detailPath);
  };

  const row = { tracker, stats, sources };
  const valueOf = (column: MetricColumn) => metricValue(column, row, view, settings.combineBonusAndBuffer);

  return (
    <tr
      onClick={handleRowClick}
      className={`group border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
        isSelected ? "bg-blue-50/40 dark:bg-blue-950/30" : ""
      } ${!tracker.is_active ? "opacity-75" : ""}`}
    >
      {/* 1. Checkbox */}
      <td data-row-control className="py-3.5 pl-4 pr-2 w-10 min-w-[40px] whitespace-nowrap cursor-default">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggleSelect}
          aria-label={`Select ${tracker.name}`}
          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer"
        />
      </td>

      {/* 2. Tracker Identity (Guaranteed no wrapping) */}
      <td className="py-3.5 px-3 min-w-[200px] max-w-[300px] whitespace-nowrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrackerStatusOrb
            health={trackerHealth(tracker.is_active, sources)}
            ringClass="ring-white dark:ring-slate-900 group-hover:ring-slate-50 dark:group-hover:ring-slate-800"
          >
            <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="sm" variant="dark" />
          </TrackerStatusOrb>

          <div className="flex items-center gap-1.5 min-w-0">
            <Link
              to={detailPath}
              className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate block"
              title={tracker.name}
            >
              {tracker.name}
            </Link>
            {tracker.definition?.abbr && tracker.definition.abbr !== tracker.name && (
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
                {tracker.definition.abbr}
              </span>
            )}
            {tracker.url && (
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors p-0.5 shrink-0"
                title={`Visit website for ${tracker.name}`}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
                  />
                </svg>
              </a>
            )}
          </div>
        </div>
      </td>

      {COLUMNS.filter((col) => visibleColumns.has(col.key)).map((col) => {
        const cellClass = `py-3.5 px-3 ${col.cellClasses}`;
        if (col.key === "group") {
          return (
            <td key={col.key} className={cellClass}>
              {tracker.last_group_event ? (
                <UserGroupBadge
                  groupName={tracker.last_group_event.to_group}
                  timestamp={tracker.last_group_event.timestamp}
                  size="xs"
                />
              ) : (
                <span className={EMPTY_CLASS}>—</span>
              )}
            </td>
          );
        }
        if (col.key === "sync") {
          return (
            <td key={col.key} className={cellClass}>
              <span
                className="text-xs text-slate-700 dark:text-slate-300 font-medium"
                title={stats ? getTimestampTooltip(tracker.last_sync) : "Enable a data source in the tracker's settings to start collecting data"}
              >
                {stats ? formatTimestamp(tracker.last_sync, settings.timeFormat) : "No data yet"}
              </span>
            </td>
          );
        }
        const cell = formatMetric(col.key, valueOf(col.key), view, settings.unitSystem);
        // Below the tracker's required ratio is worth flagging.
        const belowRequired =
          col.key === "ratio" && view === "current" && isBelowRequired(valueOf("ratio"), stats?.current.required_ratio);
        return (
          <td key={col.key} className={cellClass}>
            <span
              className={`text-xs font-semibold tabular-nums ${belowRequired ? PROBLEM_ACCENT.error.text : cell.className}`}
              title={belowRequired ? `Below the required ratio of ${stats?.current.required_ratio?.toFixed(2)}` : cell.title}
            >
              {cell.text}
            </span>
          </td>
        );
      })}

      {/* 13. Actions */}
      <td data-row-control className="py-3.5 pl-3 pr-4 w-20 min-w-[80px] whitespace-nowrap text-right cursor-default">
        <div className="flex items-center justify-end gap-1.5">
          <TrackerWarningButton tracker={tracker} sources={sources} align="right" />

          {/* Quick Manual Sync Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => onSync()}
              disabled={isSyncing || !canSync}
              title={
                syncFeedback
                  ?? (canSync ? "Sync tracker now" : "No API or qui source enabled to sync")
              }
              className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed ${
                isSyncSuccess
                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                  : isSyncFailure
                  ? "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              }`}
            >
              {isSyncSuccess ? (
                <CheckIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-in zoom-in-75 duration-150" />
              ) : isSyncFailure ? (
                <XIcon className="w-4 h-4 text-rose-600 dark:text-rose-400" strokeWidth={2.5} />
              ) : (
                <SyncIcon className={`w-4 h-4 ${isSyncing ? "animate-pulse text-blue-600" : ""}`} />
              )}
            </button>
          </div>

          <TrackersRowMenu
            trackerName={tracker.name}
            detailPath={detailPath}
            pathwayPath={pathwayPath}
            onEdit={onEditTracker}
            onDelete={onDelete}
          />
        </div>
      </td>
    </tr>
  );
});
