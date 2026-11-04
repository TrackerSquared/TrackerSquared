import { memo } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { Tracker, TrackerDataPoint } from "../../types/tracker";
import {
  bytesToString,
  formatTimestamp,
  getTimestampTooltip,
  formatDuration,
  formatDetailedDuration,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { SOURCE_BADGE_CLASSES, SOURCE_LABELS, datapointKey } from "../../utils/sources";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { SelectCheckbox } from "../common/SelectCheckbox";
import { trackerPath } from "../../utils/trackers";

interface DatapointsTableRowProps {
  datapoint: TrackerDataPoint;
  tracker?: Tracker;
  isExpanded: boolean;
  isFocused?: boolean;
  isSelected: boolean;
  // A bulk action is running on this row.
  isPending?: boolean;
  // Fading out before a bulk action removes it from the list.
  isLeaving?: boolean;
  // The row a failed bulk action stopped at.
  isFailed?: boolean;
  // Whether a change of position animates. Only on just after a bulk action,
  // so paging and filtering swap rows instantly.
  slide?: boolean;
  // These take the row, so the table can pass the same functions to every
  // row and memo can skip rows that didn't change.
  onToggleExpand: (datapoint: TrackerDataPoint) => void;
  onToggleSelect: (datapoint: TrackerDataPoint, shiftKey: boolean) => void;
  onDelete: (datapoint: TrackerDataPoint) => void;
}

interface MetricBadge {
  id: string;
  prefix?: string;
  prefixColor?: string;
  label: string;
  title?: string;
}

export const DatapointsTableRow = memo(function DatapointsTableRow({
  datapoint,
  tracker,
  isExpanded,
  isFocused = false,
  isSelected,
  isPending = false,
  isLeaving = false,
  isFailed = false,
  slide = false,
  onToggleExpand,
  onToggleSelect,
  onDelete,
}: DatapointsTableRowProps) {
  const { settings } = useSettings();
  const trackerName = tracker?.name || `Tracker #${datapoint.tracker_id}`;

  // Build clean, cohesive neutral badge list for all non-null captured metrics
  const badges: MetricBadge[] = [];

  if (datapoint.upload != null) {
    badges.push({
      id: "upload",
      prefix: "↑",
      prefixColor: "text-emerald-600 dark:text-emerald-400",
      label: bytesToString(datapoint.upload, settings.unitSystem),
      title: `Upload: ${bytesToString(datapoint.upload, settings.unitSystem)}`,
    });
  }

  if (datapoint.download != null) {
    badges.push({
      id: "download",
      prefix: "↓",
      prefixColor: "text-indigo-600 dark:text-indigo-400",
      label: bytesToString(datapoint.download, settings.unitSystem),
      title: `Download: ${bytesToString(datapoint.download, settings.unitSystem)}`,
    });
  }

  if (datapoint.seeding != null) {
    badges.push({
      id: "seeding",
      label: `${datapoint.seeding.toLocaleString()} seeding`,
      title: `Seeding: ${datapoint.seeding.toLocaleString()} torrents`,
    });
  }

  if (datapoint.seedsize != null && datapoint.seedsize > 0) {
    badges.push({
      id: "seedsize",
      label: `${bytesToString(datapoint.seedsize, settings.unitSystem)} size`,
      title: `Seed size: ${bytesToString(datapoint.seedsize, settings.unitSystem)}`,
    });
  }

  if (datapoint.bonus_points != null) {
    badges.push({
      id: "bonus_points",
      label: `${datapoint.bonus_points.toLocaleString()} BP`,
      title: `Bonus points: ${datapoint.bonus_points.toLocaleString()}`,
    });
  }

  if (datapoint.tokens != null) {
    badges.push({
      id: "tokens",
      label: `${datapoint.tokens.toLocaleString()} tokens`,
      title: `Tokens: ${datapoint.tokens.toLocaleString()}`,
    });
  }

  if (datapoint.uploads != null) {
    badges.push({
      id: "uploads",
      label: `${datapoint.uploads.toLocaleString()} uploads`,
      title: `Torrents uploaded: ${datapoint.uploads.toLocaleString()}`,
    });
  }

  if (datapoint.snatched != null) {
    badges.push({
      id: "snatched",
      label: `${datapoint.snatched.toLocaleString()} snatched`,
      title: `Torrents snatched: ${datapoint.snatched.toLocaleString()}`,
    });
  }

  if (datapoint.required_ratio != null) {
    badges.push({
      id: "required_ratio",
      label: `${datapoint.required_ratio.toFixed(2)} req ratio`,
      title: `Required ratio: ${datapoint.required_ratio.toFixed(2)}`,
    });
  }

  if (datapoint.average_seedtime != null) {
    badges.push({
      id: "average_seedtime",
      label: `${formatDuration(datapoint.average_seedtime)} avg seed`,
      title: formatDetailedDuration(datapoint.average_seedtime),
    });
  }

  return (
    // layout="position" slides the rows below up when a bulk action removes
    // rows, instead of them jumping.
    <motion.tr
      layout="position"
      transition={{ duration: slide ? 0.2 : 0, ease: "easeOut" }}
      id={`datapoint-row-${datapointKey(datapoint)}`}
      onClick={() => onToggleExpand(datapoint)}
      aria-busy={isPending || undefined}
      className={`group border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-[background-color,opacity] duration-150 cursor-pointer ${
        isLeaving ? "opacity-0 pointer-events-none" : isPending ? "opacity-50 pointer-events-none" : ""
      } ${
        isFailed
          ? "ring-2 ring-red-500/80 ring-inset bg-red-50/40 dark:bg-red-950/30"
          : isFocused
            ? "ring-2 ring-blue-500/80 ring-inset bg-blue-50/30 dark:bg-blue-950/30"
            : isSelected
              ? "bg-blue-50/40 dark:bg-blue-950/30"
              : isExpanded
                ? "bg-slate-50/60 dark:bg-slate-800/40"
                : ""
      }`}
    >
      {/* 1. Select & Expand Chevron */}
      <td className="py-3.5 pl-4 pr-2 w-16 min-w-[64px] whitespace-nowrap">
        <div className="flex items-center gap-2">
          <SelectCheckbox
            checked={isSelected}
            onToggle={(shiftKey) => onToggleSelect(datapoint, shiftKey)}
            label={`Select ${trackerName} datapoint`}
            disabled={datapoint.source === "aggregated"}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(datapoint);
            }}
            title={isExpanded ? "Collapse details" : "Expand details"}
            className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <svg
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                isExpanded ? "rotate-90 text-blue-600 dark:text-blue-400" : ""
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.5"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.25 4.5l7.5 7.5-7.5 7.5"
              />
            </svg>
          </button>
        </div>
      </td>

      {/* 2. Tracker Identity & Source */}
      <td className="py-3.5 px-3 min-w-[170px] max-w-[240px] whitespace-nowrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrackerAvatar slug={tracker?.slug} label={tracker?.definition?.abbr} name={trackerName} size="xs" variant="dark" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {tracker ? (
                <Link
                  to={trackerPath(tracker)}
                  onClick={(e) => e.stopPropagation()}
                  className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate block"
                  title={tracker.name}
                >
                  {tracker.name}
                </Link>
              ) : (
                <span className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                  {trackerName}
                </span>
              )}
              {tracker?.url && (
                <a
                  href={tracker.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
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
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              {tracker?.definition?.abbr && (
                <span className="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold rounded text-[10px] shrink-0">
                  {tracker.definition.abbr}
                </span>
              )}
              <span
                className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase tracking-wider border shrink-0 ${SOURCE_BADGE_CLASSES[datapoint.source]}`}
                title={`Source: ${SOURCE_LABELS[datapoint.source]}`}
              >
                {SOURCE_LABELS[datapoint.source]}
              </span>
            </div>
          </div>
        </div>
      </td>

      {/* 3. Timestamp */}
      <td className="py-3.5 px-3 w-36 min-w-[125px] whitespace-nowrap">
        <div>
          <span
            className="text-xs text-slate-700 dark:text-slate-200 font-medium block"
            title={getTimestampTooltip(datapoint.timestamp, settings.timeFormat)}
          >
            {formatTimestamp(datapoint.timestamp, settings.timeFormat)}
          </span>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal block mt-0.5">
            {new Date(datapoint.timestamp).toLocaleTimeString(undefined, {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        </div>
      </td>

      {/* 4. Captured Metrics */}
      <td className="py-3.5 px-3 min-w-[280px]">
        {badges.length === 0 ? (
          <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
            No metrics captured
          </span>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap">
            {badges.map((b) => (
              <span
                key={b.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/60 whitespace-nowrap shadow-2xs"
                title={b.title}
              >
                {b.prefix && (
                  <span className={`font-bold ${b.prefixColor || "text-slate-400 dark:text-slate-500"}`}>
                    {b.prefix}
                  </span>
                )}
                <span>{b.label}</span>
              </span>
            ))}
          </div>
        )}
      </td>

      {/* 5. Actions */}
      <td className="py-3.5 pl-3 pr-4 w-20 min-w-[70px] whitespace-nowrap text-right">
        <div
          className="flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onToggleExpand(datapoint)}
            title={isExpanded ? "Collapse" : "Edit datapoint"}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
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
                d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onDelete(datapoint)}
            title="Delete datapoint"
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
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
                d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
              />
            </svg>
          </button>
        </div>
      </td>
    </motion.tr>
  );
});
