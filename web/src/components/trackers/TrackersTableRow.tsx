import { useState, useRef, useEffect, memo, type MouseEvent as ReactMouseEvent } from "react";
import { Link } from "react-router-dom";
import type { Source, Tracker, TrackerStats } from "../../types/tracker";
import type { ColumnKey } from "./columns";
import {
  bytesToString,
  formatDeltaBytes,
  formatDeltaNumber,
  formatRatio,
  formatDeltaRatio,
  formatTimestamp,
  getTimestampTooltip,
  formatDuration,
  formatDetailedDuration,
} from "../../utils/format";
import { isMetricSupportedByTracker } from "../../utils/metricRegistry";
import { useSettings } from "../../context/SettingsContext";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { UserGroupBadge } from "../tracker/UserGroupBadge";
import { SourceChips } from "../tracker/SourceChips";
import { TrackerWarningButton } from "../tracker/TrackerWarningButton";
import { hasServerSyncedSource } from "../../api/sources";
import { calculateEffectiveBuffer } from "../../utils/bonusConversion";
import { trackerPath } from "../../utils/trackers";


interface TrackersTableRowProps {
  tracker: Tracker;
  stats: TrackerStats | null;
  sources: Source[];
  visibleColumns: Set<ColumnKey>;
  isSelected: boolean;
  isExpanded: boolean;
  isSyncing: boolean;
  syncFeedback: string | null;
  onToggleSelect: () => void;
  onToggleExpand: () => void;
  onToggleActive: (active: boolean) => Promise<void>;
  onSync: () => Promise<void>;
  onEditTracker: () => void;
  onEditCredentials: () => void;
  onLinkProwlarr: () => void;
  onDelete: () => void;
}

export const TrackersTableRow = memo(function TrackersTableRow({
  tracker,
  stats,
  sources,
  visibleColumns,
  isSelected,
  isExpanded,
  isSyncing,
  syncFeedback,
  onToggleSelect,
  onToggleExpand,
  onToggleActive,
  onSync,
  onEditTracker,
  onEditCredentials,
  onLinkProwlarr,
  onDelete,
}: TrackersTableRowProps) {
  const { settings } = useSettings();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const canSync = hasServerSyncedSource(sources);
  const isSyncSuccess = syncFeedback === "Synced";
  const isSyncFailure = syncFeedback !== null && !isSyncSuccess;
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isMenuOpen]);

  const handleStatusToggle = async (e: ReactMouseEvent) => {
    e.stopPropagation();
    if (isTogglingStatus) return;
    setIsTogglingStatus(true);
    try {
      await onToggleActive(!tracker.is_active);
    } finally {
      setIsTogglingStatus(false);
    }
  };

  // Calculations
  const uploadBytes = stats?.current.upload ?? null;
  const downloadBytes = stats?.current.download ?? null;
  const prevUpload = stats?.previous.upload ?? null;
  const prevDownload = stats?.previous.download ?? null;

  const hasTraffic = uploadBytes != null && downloadBytes != null;
  const hasPrevTraffic = prevUpload != null && prevDownload != null;
  const bufferBytes = hasTraffic ? uploadBytes! - downloadBytes! : null;
  const prevBuffer = hasPrevTraffic ? prevUpload! - prevDownload! : null;
  const deltaBufferBytes = (bufferBytes != null && prevBuffer != null) ? bufferBytes - prevBuffer : null;

  const bonusPoints = stats?.current.bonus_points ?? null;
  const prevBonusPoints = stats?.previous.bonus_points ?? null;
  const uploadConversion = tracker.definition?.bonus_conversion?.upload;

  const effectiveBuffer = calculateEffectiveBuffer(bufferBytes, bonusPoints, uploadConversion, {
    upload: uploadBytes,
    download: downloadBytes,
  });
  const prevEffectiveBuffer = calculateEffectiveBuffer(prevBuffer, prevBonusPoints, uploadConversion, {
    upload: prevUpload,
    download: prevDownload,
  });
  const deltaEffectiveBuffer = (effectiveBuffer != null && prevEffectiveBuffer != null)
    ? effectiveBuffer - prevEffectiveBuffer
    : null;

  const displayBufferBytes = settings.combineBonusAndBuffer && effectiveBuffer != null
    ? effectiveBuffer
    : bufferBytes;
  const displayBufferDeltaBytes = settings.combineBonusAndBuffer && deltaEffectiveBuffer != null
    ? deltaEffectiveBuffer
    : deltaBufferBytes;
  const bonusReserveDiff = (effectiveBuffer != null && bufferBytes != null)
    ? Math.max(0, effectiveBuffer - bufferBytes)
    : 0;

  const { ratio: ratioNum, text: ratioStr } = formatRatio(uploadBytes, downloadBytes);
  const { ratio: prevRatioNum } = formatRatio(prevUpload, prevDownload);
  const deltaRatio =
    Number.isFinite(ratioNum) && Number.isFinite(prevRatioNum)
      ? ratioNum - prevRatioNum
      : 0;

  const uploadDelta = formatDeltaBytes(stats?.delta.upload, settings.unitSystem);
  const downloadDelta = formatDeltaBytes(stats?.delta.download, settings.unitSystem);
  const bufferDelta = formatDeltaBytes(displayBufferDeltaBytes, settings.unitSystem);

  const seedingCount = stats?.current.seeding ?? null;
  const seedSizeBytes = stats?.current.seedsize ?? null;
  const tokens = stats?.current.tokens ?? null;
  const avgSeedtime = stats?.current.average_seedtime ?? null;
  const uploadsCount = stats?.current.uploads ?? null;
  const snatchedCount = stats?.current.snatched ?? null;
  const requiredRatio = stats?.current.required_ratio ?? null;

  const uploadsDelta = formatDeltaNumber(stats?.delta.uploads);
  const snatchedDelta = formatDeltaNumber(stats?.delta.snatched);
  const requiredRatioDelta = formatDeltaRatio(stats?.delta.required_ratio);

  const hasSeeding =
    isMetricSupportedByTracker(tracker, "seeding") || seedingCount != null;
  const hasBonus =
    isMetricSupportedByTracker(tracker, "bonus_points") || bonusPoints != null;
  const hasTokens =
    isMetricSupportedByTracker(tracker, "tokens") || tokens != null;
  const hasAvgSeedtime =
    isMetricSupportedByTracker(tracker, "average_seedtime") || avgSeedtime != null;
  const hasUploads =
    isMetricSupportedByTracker(tracker, "uploads") || uploadsCount != null;
  const hasSnatched =
    isMetricSupportedByTracker(tracker, "snatched") || snatchedCount != null;
  const hasRequiredRatio =
    isMetricSupportedByTracker(tracker, "required_ratio") || requiredRatio != null;


  return (
    <tr
      onClick={onToggleExpand}
      className={`group border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
        isSelected ? "bg-blue-50/40 dark:bg-blue-950/30" : ""
      } ${!tracker.is_active ? "opacity-75" : ""}`}
    >
      {/* 1. Checkbox & Expand Chevron */}
      <td className="py-3.5 pl-4 pr-2 w-14 min-w-[56px] whitespace-nowrap">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isSelected}
            onClick={(e) => e.stopPropagation()}
            onChange={onToggleSelect}
            aria-label={`Select ${tracker.name}`}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand();
            }}
            title={isExpanded ? "Collapse row details" : "Expand row details"}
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
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </button>
        </div>
      </td>

      {/* 2. Tracker Identity (Guaranteed no wrapping) */}
      <td className="py-3.5 px-3 min-w-[200px] max-w-[300px] whitespace-nowrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="sm" variant="dark" />

          <div className="flex items-center gap-1.5 min-w-0">
            <Link
              to={trackerPath(tracker)}
              onClick={(e) => e.stopPropagation()}
              className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate block"
              title={tracker.name}
            >
              {tracker.name}
            </Link>
            {tracker.definition?.abbr && (
              <span className="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold rounded text-[10px] shrink-0">
                {tracker.definition.abbr}
              </span>
            )}
            {tracker.url && (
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
        </div>
      </td>

      {/* 3. Status Switch */}
      {visibleColumns.has("status") && (
        <td className="py-3.5 px-3 w-28 min-w-[112px] whitespace-nowrap">
          <button
            type="button"
            onClick={handleStatusToggle}
            disabled={isTogglingStatus}
            title={`Click to ${tracker.is_active ? "pause" : "activate"} tracker`}
            className={`w-22 justify-center inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              tracker.is_active
                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/80 dark:border-emerald-800/60"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                tracker.is_active ? "bg-emerald-500 animate-pulse" : "bg-slate-400 dark:bg-slate-500"
              }`}
            />
            <span>{tracker.is_active ? "Active" : "Paused"}</span>
          </button>
        </td>
      )}

      {/* User Group */}
      {visibleColumns.has("group") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          {tracker.last_group_event ? (
            <UserGroupBadge
              groupName={tracker.last_group_event.to_group}
              timestamp={tracker.last_group_event.timestamp}
              size="xs"
            />
          ) : (
            <span className="text-slate-400 dark:text-slate-600 text-xs">—</span>
          )}
        </td>
      )}

      {/* 4. Ratio */}
      {visibleColumns.has("ratio") && (
        <td className="py-3.5 px-3 w-24 min-w-[96px] whitespace-nowrap">
          <div>
            <span
              className={`inline-block font-bold text-xs px-2 py-0.5 rounded-md ${
                ratioNum >= 2.0
                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-black"
                  : ratioNum >= 1.0
                  ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                  : ratioNum > 0
                  ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              {ratioStr}
            </span>
            {deltaRatio !== 0 && (
              <div
                className={`text-[10px] font-medium mt-0.5 ${
                  deltaRatio > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {deltaRatio > 0 ? `+${deltaRatio.toFixed(2)}` : deltaRatio.toFixed(2)}
              </div>
            )}
          </div>
        </td>
      )}

      {/* 5. Buffer */}
      {visibleColumns.has("buffer") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          <div>
            <span
              className={`text-xs font-bold block ${
                displayBufferBytes != null && displayBufferBytes >= 0
                  ? "text-slate-900 dark:text-slate-100"
                  : displayBufferBytes != null
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-slate-400 dark:text-slate-500"
              }`}
            >
              {displayBufferBytes != null
                ? `${displayBufferBytes >= 0 ? "+" : "-"}${bytesToString(Math.abs(displayBufferBytes), settings.unitSystem)}`
                : "—"}
            </span>
            {!bufferDelta.isZero && (
              <span
                className={`text-[10px] font-medium block ${
                  bufferDelta.isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {bufferDelta.text}
              </span>
            )}
            {settings.combineBonusAndBuffer && uploadConversion && bonusReserveDiff > 0 && (
              <span className="text-[10px] text-sky-600 dark:text-sky-400 block font-medium">
                +{bytesToString(bonusReserveDiff, settings.unitSystem)} BP
              </span>
            )}
          </div>
        </td>
      )}

      {/* 6. Seed Size (Split) */}
      {visibleColumns.has("seedsize") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          {seedSizeBytes != null && seedSizeBytes > 0 ? (
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {bytesToString(seedSizeBytes, settings.unitSystem)}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* 7. Upload (Split) */}
      {visibleColumns.has("upload") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          <div>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 block">
              {uploadBytes != null ? bytesToString(uploadBytes, settings.unitSystem) : "—"}
            </span>
            {!uploadDelta.isZero && (
              <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 block">
                {uploadDelta.text}
              </span>
            )}
          </div>
        </td>
      )}

      {/* 8. Download (Split) */}
      {visibleColumns.has("download") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              {downloadBytes != null ? bytesToString(downloadBytes, settings.unitSystem) : "—"}
            </span>
            {!downloadDelta.isZero && (
              <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 block">
                {downloadDelta.text}
              </span>
            )}
          </div>
        </td>
      )}

      {/* 9. Seeding (Split) */}
      {visibleColumns.has("seeding") && (
        <td className="py-3.5 px-3 w-28 min-w-[112px] whitespace-nowrap">
          {hasSeeding && seedingCount != null ? (
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {seedingCount.toLocaleString()}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* Avg Seedtime (Split) */}
      {visibleColumns.has("avg_seedtime") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          {hasAvgSeedtime && avgSeedtime != null ? (
            <span
              className="text-xs font-semibold text-slate-800 dark:text-slate-100"
              title={formatDetailedDuration(avgSeedtime)}
            >
              {formatDuration(avgSeedtime)}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* 10. Bonus Points (Split) */}
      {visibleColumns.has("bonus") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          {hasBonus && bonusPoints != null ? (
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              {formatDeltaNumber(bonusPoints).text.replace(/^\+/, "")} BP
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* 11. Tokens (Split) */}
      {visibleColumns.has("tokens") && (
        <td className="py-3.5 px-3 w-24 min-w-[96px] whitespace-nowrap">
          {hasTokens && tokens != null ? (
            <span className="text-xs font-semibold text-purple-700 dark:text-purple-400">
              {tokens}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* 12. Last Sync & Frequency */}
      {visibleColumns.has("sync") && (
        <td className="py-3.5 px-3 w-32 min-w-[128px] whitespace-nowrap">
          <div>
            <span
              className="text-xs text-slate-700 dark:text-slate-300 font-medium block"
              title={stats ? getTimestampTooltip(tracker.last_sync) : "Enable a data source in the tracker's settings to start collecting data"}
            >
              {stats ? formatTimestamp(tracker.last_sync, settings.timeFormat) : "No data yet"}
            </span>
            <SourceChips sources={sources} className="mt-1" />
          </div>
        </td>
      )}

      {/* Uploads */}
      {visibleColumns.has("uploads") && (
        <td className="py-3.5 px-3 w-28 min-w-[112px] whitespace-nowrap">
          {hasUploads && uploadsCount != null ? (
            <div>
              <span className="text-xs font-semibold text-violet-700 dark:text-violet-400 block">
                {uploadsCount.toLocaleString()}
              </span>
              {!uploadsDelta.isZero && (
                <span
                  className={`text-[10px] font-medium block ${
                    uploadsDelta.isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {uploadsDelta.text}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* Snatched */}
      {visibleColumns.has("snatched") && (
        <td className="py-3.5 px-3 w-28 min-w-[112px] whitespace-nowrap">
          {hasSnatched && snatchedCount != null ? (
            <div>
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 block">
                {snatchedCount.toLocaleString()}
              </span>
              {!snatchedDelta.isZero && (
                <span
                  className={`text-[10px] font-medium block ${
                    snatchedDelta.isPositive ? "text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {snatchedDelta.text}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* Required Ratio */}
      {visibleColumns.has("required_ratio") && (
        <td className="py-3.5 px-3 w-28 min-w-[112px] whitespace-nowrap">
          {hasRequiredRatio && requiredRatio != null ? (
            <div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 block">
                {requiredRatio.toFixed(2)}
              </span>
              {!requiredRatioDelta.isZero && (
                <span
                  className={`text-[10px] font-medium block ${
                    requiredRatioDelta.isPositive ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {requiredRatioDelta.text}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xs">—</span>
          )}
        </td>
      )}

      {/* 13. Actions & Kebab Menu */}
      <td className="py-3.5 pl-3 pr-4 w-20 min-w-[80px] whitespace-nowrap text-right">
        <div
          className="flex items-center justify-end gap-1.5 relative"
          onClick={(e) => e.stopPropagation()}
        >
          <TrackerWarningButton tracker={tracker} sources={sources} align="right" />

          {/* Quick Manual Sync Button */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSync();
              }}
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
                <svg
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-in zoom-in-75 duration-150"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="2.5"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              ) : isSyncFailure ? (
                <svg
                  className="w-4 h-4 text-rose-600 dark:text-rose-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="2.5"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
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
          </div>

          {/* Kebab More Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMenuOpen(!isMenuOpen);
              }}
              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="More actions"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
              </svg>
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-lg py-1 z-30 text-left animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onEditTracker();
                  }}
                  className="w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <span>⚙️</span>
                  <span>Edit Tracker Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onEditCredentials();
                  }}
                  className="w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <span>🔑</span>
                  <span>Edit Credentials</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onLinkProwlarr();
                  }}
                  className="w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <span>📡</span>
                  <span>Link Prowlarr Indexer</span>
                </button>

                <Link
                  to={trackerPath(tracker)}
                  className="w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <span>📊</span>
                  <span>View Detail Page</span>
                </Link>

                {tracker.url && (
                  <a
                    href={tracker.url}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <span>🌐</span>
                    <span>Visit Tracker Site</span>
                  </a>
                )}

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onDelete();
                  }}
                  className="w-full px-3 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
                >
                  <span>🗑️</span>
                  <span>Delete Tracker</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
});
