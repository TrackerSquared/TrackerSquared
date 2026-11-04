import { memo } from "react";
import { useNavigate, Link } from "react-router-dom";
import type { Source, Tracker, TrackerStats } from "../types/tracker";
import { useSourceSync } from "../hooks/useSourceSync";
import { TrackerTags } from "../components/tracker/TrackerTags";
import { PROBLEM_ACCENT } from "../components/ui/chipStyles";
import { TrackerWarningButton } from "../components/tracker/TrackerWarningButton";
import { sourceProblems } from "../utils/sources";
import {
  bytesToString,
  formatDeltaBytes,
  formatDeltaNumber,
  formatBuffer,
  formatRatio,
  formatTimestamp,
  getTimestampTooltip,
  formatDuration,
  formatDetailedDuration,
  formatDeltaDuration,
} from "../utils/format";
import { isMetricSupportedByTracker } from "../utils/metricRegistry";
import { useSettings } from "../context/SettingsContext";
import { TrackerAvatar } from "../components/ui/TrackerAvatar";
import {
  calculateEffectiveBuffer,
} from "../utils/bonusConversion";
import { trackerPath } from "../utils/trackers";


export interface TrackerCardProps {
  tracker: Tracker;
  stats?: TrackerStats | null;
  sources: Source[];
  onSync?: () => void;
}

function areTrackerCardPropsEqual(prev: TrackerCardProps, next: TrackerCardProps): boolean {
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

export const TrackerCard = memo(function TrackerCard({ tracker, stats, sources, onSync }: TrackerCardProps) {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const { canSync, isSyncing, feedback: syncFeedback, sync } = useSourceSync(tracker.id, sources, onSync);

  const goToTrackerPage = () => {
    navigate(trackerPath(tracker));
  };

  const handleSync = (e: React.MouseEvent) => {
    e.stopPropagation();
    sync();
  };

  // Calculations
  const currentUpload = stats?.current.upload ?? null;
  const currentDownload = stats?.current.download ?? null;
  const prevUpload = stats?.previous.upload ?? null;
  const prevDownload = stats?.previous.download ?? null;

  const hasTraffic = currentUpload != null && currentDownload != null;
  const hasPrevTraffic = prevUpload != null && prevDownload != null;
  const currentBuffer = hasTraffic ? currentUpload! - currentDownload! : null;
  const prevBuffer = hasPrevTraffic ? prevUpload! - prevDownload! : null;
  const deltaBufferBytes = (currentBuffer != null && prevBuffer != null) ? currentBuffer - prevBuffer : null;

  // Bonus Conversion & Effective Buffer
  const uploadConversion = tracker.definition?.bonus_conversion?.upload;
  const currentBP = stats?.current.bonus_points ?? null;
  const prevBP = stats?.previous.bonus_points ?? null;

  const effectiveBuffer = calculateEffectiveBuffer(currentBuffer, currentBP, uploadConversion, {
    upload: currentUpload,
    download: currentDownload,
  });
  const prevEffectiveBuffer = calculateEffectiveBuffer(prevBuffer, prevBP, uploadConversion, {
    upload: prevUpload,
    download: prevDownload,
  });
  const deltaEffectiveBuffer = (effectiveBuffer != null && prevEffectiveBuffer != null)
    ? effectiveBuffer - prevEffectiveBuffer
    : null;

  const displayBuffer = settings.combineBonusAndBuffer && effectiveBuffer != null
    ? effectiveBuffer
    : currentBuffer;
  const displayBufferDeltaBytes = settings.combineBonusAndBuffer && deltaEffectiveBuffer != null
    ? deltaEffectiveBuffer
    : deltaBufferBytes;

  const { ratio: currentRatioNum, text: currentRatioStr } = formatRatio(currentUpload, currentDownload);
  const { ratio: prevRatioNum } = formatRatio(prevUpload, prevDownload);
  const deltaRatio = Number.isFinite(currentRatioNum) && Number.isFinite(prevRatioNum)
    ? currentRatioNum - prevRatioNum
    : 0;

  const uploadDelta = formatDeltaBytes(stats?.delta.upload, settings.unitSystem);
  const downloadDelta = formatDeltaBytes(stats?.delta.download, settings.unitSystem);
  const bufferDelta = formatDeltaBytes(displayBufferDeltaBytes, settings.unitSystem);
  const bonusDelta = formatDeltaNumber(stats?.delta.bonus_points ?? 0);
  const seedingDelta = formatDeltaNumber(stats?.delta.seeding ?? 0);
  const seedsizeDelta = formatDeltaBytes(stats?.delta.seedsize ?? 0, settings.unitSystem);
  const uploadsDelta = formatDeltaNumber(stats?.delta.uploads ?? 0);
  const snatchedDelta = formatDeltaNumber(stats?.delta.snatched ?? 0);
  const tokensDelta = formatDeltaNumber(stats?.delta.tokens ?? 0);
  const avgSeedtimeDelta = formatDeltaDuration(stats?.delta.average_seedtime);

  const hasBonus = isMetricSupportedByTracker(tracker, "bonus_points") || stats?.current.bonus_points != null;
  const hasSeeding = isMetricSupportedByTracker(tracker, "seeding") || stats?.current.seeding != null;
  const hasSeedsize = isMetricSupportedByTracker(tracker, "seedsize") || stats?.current.seedsize != null;
  const hasUploads = isMetricSupportedByTracker(tracker, "uploads") || stats?.current.uploads != null;
  const hasSnatched = isMetricSupportedByTracker(tracker, "snatched") || stats?.current.snatched != null;
  const hasTokens = isMetricSupportedByTracker(tracker, "tokens") || stats?.current.tokens != null;
  const hasRequiredRatio = isMetricSupportedByTracker(tracker, "required_ratio") || stats?.current.required_ratio != null;
  const hasAvgSeedtime = isMetricSupportedByTracker(tracker, "average_seedtime") || stats?.current.average_seedtime != null;

  // Third Hub Slot Ordering:
  // When combined: Ratio, Effective Buffer, then: Seed Size -> Seeding -> Snatched
  // When separate: Ratio, Buffer, then: Bonus Points -> Seed Size -> Seeding -> Snatched
  const showBonusInHub = !settings.combineBonusAndBuffer && hasBonus;
  const showSeedsizeInHub = settings.combineBonusAndBuffer
    ? hasSeedsize
    : (!hasBonus && hasSeedsize);
  const showSeedingInHub = settings.combineBonusAndBuffer
    ? (!hasSeedsize && hasSeeding)
    : (!hasBonus && !hasSeedsize && hasSeeding);
  const showSnatchedInHub = settings.combineBonusAndBuffer
    ? (!hasSeedsize && !hasSeeding && hasSnatched)
    : (!hasBonus && !hasSeedsize && !hasSeeding && hasSnatched);
  const showTokensInHub = !showBonusInHub && !showSeedsizeInHub && !showSeedingInHub && !showSnatchedInHub && hasTokens;

  const showThirdHubSlot = showBonusInHub || showSeedsizeInHub || showSeedingInHub || showSnatchedInHub || showTokensInHub;

  // Stale or failing sources: shown as a coloured strip on the left edge.
  const problems = sourceProblems(tracker.is_active, sources);
  const accent = problems.length > 0 ? PROBLEM_ACCENT[problems[0].status] : null;

  return (
    <article
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("a, button, input, select, textarea")) {
          goToTrackerPage();
        }
      }}
      className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer group"
    >
      {accent && <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${accent.bar}`} />}
      <div>
        {/* Header: Avatar, Name, URL, Platform & Status Badge */}
        <div className="flex items-start justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {/* Logo / Favicon Avatar */}
            <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="md" variant="blue" />

            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight truncate">
                <Link
                  to={trackerPath(tracker)}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xs"
                >
                  {tracker.name}
                </Link>
              </h2>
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
            </div>
          </div>
        </div>

        <TrackerTags tracker={tracker} sources={sources} className="mb-4" />

        {/* Primary Metric Hub: Ratio, Buffer, Bonus Points or Seeding */}
        <div className={`grid ${showThirdHubSlot ? "grid-cols-3" : "grid-cols-2"} gap-2 bg-slate-50/80 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-100 dark:border-slate-800 mb-3.5 text-center`}>
          {/* 1. Ratio */}
          <div className="flex flex-col justify-between">
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
              Ratio
            </span>
            <div
              className={`text-lg font-black tracking-tight leading-tight my-0.5 truncate ${
                currentRatioNum >= 1 || currentRatioNum === Infinity
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {currentRatioStr}
            </div>
            <div className="text-[10px] font-semibold">
              {deltaRatio > 0 ? (
                <span className="text-emerald-600 dark:text-emerald-400">↑ +{deltaRatio.toFixed(2)}</span>
              ) : deltaRatio < 0 ? (
                <span className="text-rose-600 dark:text-rose-400">↓ {deltaRatio.toFixed(2)}</span>
              ) : (
                <span className="text-slate-400 dark:text-slate-500">±0.00</span>
              )}
            </div>
          </div>

          {/* 2. Buffer */}
          <div className={`flex flex-col justify-between ${showThirdHubSlot ? "border-x border-slate-200/60 dark:border-slate-700/60 px-1" : "border-l border-slate-200/60 dark:border-slate-700/60 pl-1"}`}>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate" title="Buffer">
              Buffer
            </span>
            <div
              className={`text-sm sm:text-base font-black tracking-tight leading-tight my-0.5 truncate ${
                displayBuffer != null && displayBuffer >= 0
                  ? "text-slate-900 dark:text-slate-100"
                  : displayBuffer != null
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-400 dark:text-slate-500"
              }`}
              title={formatBuffer(displayBuffer, settings.unitSystem)}
            >
              {formatBuffer(displayBuffer, settings.unitSystem)}
            </div>
            <div className="text-[10px] font-semibold truncate">
              {bufferDelta.isPositive ? (
                <span className="text-emerald-600 dark:text-emerald-400">↑ {bufferDelta.text}</span>
              ) : bufferDelta.isNegative ? (
                <span className="text-rose-600 dark:text-rose-400">↓ {bufferDelta.text}</span>
              ) : (
                <span className="text-slate-400 dark:text-slate-500">0 B</span>
              )}
            </div>
          </div>

          {/* 3. Bonus Points or Seed Size or Seeding or Snatched or Tokens */}
          {showBonusInHub && (
            <div className="flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate">
                Bonus
              </span>
              <div
                className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 tracking-tight leading-tight my-0.5 truncate"
                title={stats?.current.bonus_points != null ? stats.current.bonus_points.toLocaleString() : "—"}
              >
                {stats?.current.bonus_points != null ? stats.current.bonus_points.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] font-semibold truncate">
                {bonusDelta.isPositive ? (
                  <span className="text-amber-600 dark:text-amber-400">↑ +{bonusDelta.text}</span>
                ) : bonusDelta.isNegative ? (
                  <span className="text-rose-600 dark:text-rose-400">↓ {bonusDelta.text}</span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">0</span>
                )}
              </div>
            </div>
          )}

          {showSeedsizeInHub && (
            <div className="flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate">
                Seed Size
              </span>
              <div
                className="text-sm sm:text-base font-black text-cyan-600 dark:text-cyan-400 tracking-tight leading-tight my-0.5 truncate"
                title={stats?.current.seedsize != null ? bytesToString(stats.current.seedsize, settings.unitSystem) : "—"}
              >
                {stats?.current.seedsize != null ? bytesToString(stats.current.seedsize, settings.unitSystem) : "—"}
              </div>
              <div className="text-[10px] font-semibold truncate">
                {seedsizeDelta.isPositive ? (
                  <span className="text-cyan-600 dark:text-cyan-400">↑ +{seedsizeDelta.text}</span>
                ) : seedsizeDelta.isNegative ? (
                  <span className="text-rose-600 dark:text-rose-400">↓ {seedsizeDelta.text}</span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">0 B</span>
                )}
              </div>
            </div>
          )}

          {showSeedingInHub && (
            <div className="flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate">
                Seeding
              </span>
              <div
                className="text-sm sm:text-base font-black text-teal-600 dark:text-teal-400 tracking-tight leading-tight my-0.5 truncate"
                title={stats?.current.seeding != null ? `${stats.current.seeding.toLocaleString()} torrents` : "—"}
              >
                {stats?.current.seeding != null ? stats.current.seeding.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] font-semibold truncate">
                {seedingDelta.isPositive ? (
                  <span className="text-teal-600 dark:text-teal-400">↑ +{seedingDelta.text}</span>
                ) : seedingDelta.isNegative ? (
                  <span className="text-rose-600 dark:text-rose-400">↓ {seedingDelta.text}</span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">0</span>
                )}
              </div>
            </div>
          )}

          {showSnatchedInHub && (
            <div className="flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate">
                Snatched
              </span>
              <div
                className="text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 tracking-tight leading-tight my-0.5 truncate"
                title={stats?.current.snatched != null ? `${stats.current.snatched.toLocaleString()} torrents` : "—"}
              >
                {stats?.current.snatched != null ? stats.current.snatched.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] font-semibold truncate">
                {snatchedDelta.isPositive ? (
                  <span className="text-rose-600 dark:text-rose-400">↑ +{snatchedDelta.text}</span>
                ) : snatchedDelta.isNegative ? (
                  <span className="text-slate-600 dark:text-slate-400">↓ {snatchedDelta.text}</span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">0</span>
                )}
              </div>
            </div>
          )}

          {showTokensInHub && (
            <div className="flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block truncate">
                Tokens
              </span>
              <div
                className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 tracking-tight leading-tight my-0.5 truncate"
                title={stats?.current.tokens != null ? stats.current.tokens.toLocaleString() : "—"}
              >
                {stats?.current.tokens != null ? stats.current.tokens.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] font-semibold truncate">
                {tokensDelta.isPositive ? (
                  <span className="text-amber-600 dark:text-amber-400">↑ +{tokensDelta.text}</span>
                ) : tokensDelta.isNegative ? (
                  <span className="text-rose-600 dark:text-rose-400">↓ {tokensDelta.text}</span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">0</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Traffic Breakdown: Upload, Download, and Secondary Metrics */}
        <div className="space-y-1.5 text-xs bg-slate-50/40 dark:bg-slate-800/30 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800">
          {/* Upload Row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
              <span className="w-4 h-4 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-[10px] font-bold">
                ↑
              </span>
              <span>Upload</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {currentUpload != null ? bytesToString(currentUpload, settings.unitSystem) : "—"}
              </span>
              {uploadDelta.isPositive && (
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded ring-1 ring-emerald-600/20 dark:ring-emerald-500/30">
                  {uploadDelta.text}
                </span>
              )}
            </div>
          </div>

          {/* Download Row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
              <span className="w-4 h-4 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-bold">
                ↓
              </span>
              <span>Download</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {currentDownload != null ? bytesToString(currentDownload, settings.unitSystem) : "—"}
              </span>
              {downloadDelta.isPositive && (
                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded ring-1 ring-indigo-600/20 dark:ring-indigo-500/30">
                  {downloadDelta.text}
                </span>
              )}
            </div>
          </div>

          {/* Bonus Points Row (if not in hub and bonus is available) */}
          {hasBonus && !showBonusInHub && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center text-[10px] font-bold">
                  ★
                </span>
                <span>Bonus</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.bonus_points != null ? stats.current.bonus_points.toLocaleString() : "—"}
                </span>
                {bonusDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded ring-1 ring-amber-600/20 dark:ring-amber-500/30">
                    +{bonusDelta.text}
                  </span>
                )}
                {bonusDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded ring-1 ring-rose-600/20 dark:ring-rose-500/30">
                    {bonusDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Seeding Row (if not in hub and seeding is available) */}
          {hasSeeding && !showSeedingInHub && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center text-[10px] font-bold">
                  🌱
                </span>
                <span>Seeding</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.seeding != null ? `${stats.current.seeding.toLocaleString()} torrents` : "—"}
                </span>
                {seedingDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded ring-1 ring-teal-600/20 dark:ring-teal-500/30">
                    +{seedingDelta.text}
                  </span>
                )}
                {seedingDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded ring-1 ring-rose-600/20 dark:ring-rose-500/30">
                    {seedingDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Seed Size Row (if not in hub and seedsize is available) */}
          {hasSeedsize && !showSeedsizeInHub && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 flex items-center justify-center text-[10px] font-bold">
                  💽
                </span>
                <span>Seed Size</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.seedsize != null ? bytesToString(stats.current.seedsize, settings.unitSystem) : "—"}
                </span>
                {seedsizeDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/60 px-1.5 py-0.5 rounded ring-1 ring-cyan-600/20 dark:ring-cyan-500/30">
                    +{seedsizeDelta.text}
                  </span>
                )}
                {seedsizeDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded ring-1 ring-rose-600/20 dark:ring-rose-500/30">
                    {seedsizeDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Tokens Row (if not in hub and tokens is available) */}
          {hasTokens && !showTokensInHub && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center text-[10px] font-bold">
                  🎟️
                </span>
                <span>Tokens</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.tokens != null ? stats.current.tokens.toLocaleString() : "—"}
                </span>
                {tokensDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded ring-1 ring-amber-600/20 dark:ring-amber-500/30">
                    +{tokensDelta.text}
                  </span>
                )}
                {tokensDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded ring-1 ring-rose-600/20 dark:ring-rose-500/30">
                    {tokensDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Snatched Row */}
          {hasSnatched && !showSnatchedInHub && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center text-[10px] font-bold">
                  📥
                </span>
                <span>Snatched</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.snatched != null ? `${stats.current.snatched.toLocaleString()} torrents` : "—"}
                </span>
                {snatchedDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded ring-1 ring-rose-600/20 dark:ring-rose-500/30">
                    +{snatchedDelta.text}
                  </span>
                )}
                {snatchedDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                    {snatchedDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Uploads Row */}
          {hasUploads && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center text-[10px] font-bold">
                  📤
                </span>
                <span>Uploads</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.uploads != null ? `${stats.current.uploads.toLocaleString()} torrents` : "—"}
                </span>
                {uploadsDelta.isPositive && (
                  <span className="text-[10px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 px-1.5 py-0.5 rounded ring-1 ring-violet-600/20 dark:ring-violet-500/30">
                    +{uploadsDelta.text}
                  </span>
                )}
                {uploadsDelta.isNegative && (
                  <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                    {uploadsDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Required Ratio Row */}
          {hasRequiredRatio && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 flex items-center justify-center text-[10px] font-bold">
                  ⚖️
                </span>
                <span>Req. Ratio</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {stats?.current.required_ratio != null ? stats.current.required_ratio.toFixed(2) : "—"}
                </span>
                {stats?.current.required_ratio != null && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      currentRatioNum >= stats.current.required_ratio
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                        : "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                    }`}
                  >
                    {currentRatioNum >= stats.current.required_ratio ? "OK" : "Below"}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Average Seedtime Row */}
          {hasAvgSeedtime && stats?.current.average_seedtime != null && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-4 h-4 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center text-[10px] font-bold">
                  ⏱️
                </span>
                <span>Avg Seedtime</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="font-bold text-slate-900 dark:text-slate-100"
                  title={formatDetailedDuration(stats.current.average_seedtime)}
                >
                  {formatDuration(stats.current.average_seedtime)}
                </span>
                {!avgSeedtimeDelta.isZero && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      avgSeedtimeDelta.isPositive
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                        : "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                    }`}
                  >
                    {avgSeedtimeDelta.text}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer: Relative sync time, Quick sync button, View details */}
      <div className="flex items-center justify-between pt-3 text-xs font-medium text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 mt-4">
        {/* Left: Last Synced indicator */}
        <div className="flex items-center gap-1.5 text-slate-400 dark:text-slate-500 text-[11px] truncate">
          {problems.length > 0 && !isSyncing ? (
            <TrackerWarningButton tracker={tracker} sources={sources} size="sm" />
          ) : (
          <svg
            className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? "animate-spin text-blue-600" : "text-slate-400 dark:text-slate-500"}`}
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
          <span
            className="truncate"
            title={getTimestampTooltip(tracker.last_sync, settings.timeFormat)}
          >
            {syncFeedback ? (
              <span className={syncFeedback === "Synced" ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-rose-600 dark:text-rose-400 font-semibold"}>
                {syncFeedback}
              </span>
            ) : stats ? (
              `Synced ${formatTimestamp(tracker.last_sync, settings.timeFormat)}`
            ) : (
              <span title="Enable a data source in the tracker's settings to start collecting data">
                No data yet
              </span>
            )}
          </span>
        </div>

        {/* Right: Quick actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing || !canSync}
            title={canSync ? "Sync tracker now" : "No API or qui source enabled to sync"}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
              !canSync
                ? "text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-40"
                : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50"
            }`}
          >
            <svg
              className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-blue-600" : ""}`}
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
          </button>
          <Link
            to={trackerPath(tracker)}
            className="flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xs"
          >
            <span>Details</span>
            <span className="text-slate-400 dark:text-slate-500 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all duration-150">
              →
            </span>
          </Link>
        </div>
      </div>
    </article>
  );
}, areTrackerCardPropsEqual);

