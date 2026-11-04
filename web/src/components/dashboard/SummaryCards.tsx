import { useMemo } from "react";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import {
  bytesToString,
  formatDeltaBytes,
  formatDeltaNumber,
  formatBuffer,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import {
  calculateReserveBuffer,
  calculateEffectiveBuffer,
} from "../../utils/bonusConversion";

interface SummaryCardsProps {
  trackersWithStats: TrackerWithStats[];
  range?: QueryRange;
}

export function SummaryCards({
  trackersWithStats,
  range = "1w",
}: SummaryCardsProps) {
  const { settings } = useSettings();
  const summary = useMemo(() => {
    let totalUpload = 0;
    let totalDownload = 0;
    let totalUploadDelta = 0;
    let totalDownloadDelta = 0;
    let totalBonusPoints = 0;
    let totalBonusPointsDelta = 0;

    let totalBonusBuffer = 0;
    let totalBonusBufferDelta = 0;
    let totalEffectiveBuffer = 0;
    let totalEffectiveBufferDelta = 0;

    for (const { tracker, stats } of trackersWithStats) {
      if (stats) {
        const curUp = stats.current.upload ?? 0;
        const curDown = stats.current.download ?? 0;
        const dUp = stats.delta.upload ?? 0;
        const dDown = stats.delta.download ?? 0;
        const curBP = stats.current.bonus_points ?? 0;
        const dBP = stats.delta.bonus_points ?? 0;
        const prevBP = stats.previous.bonus_points ?? curBP;

        totalUpload += curUp;
        totalDownload += curDown;
        totalUploadDelta += dUp;
        totalDownloadDelta += dDown;
        totalBonusPoints += curBP;
        totalBonusPointsDelta += dBP;

        const curRealBuf = curUp - curDown;
        const prevRealBuf = (stats.previous.upload ?? curUp) - (stats.previous.download ?? curDown);

        const uploadTarget = tracker.definition?.bonus_conversion?.upload;
        const curBonusBuf = calculateReserveBuffer(curBP, uploadTarget);
        const prevBonusBuf = calculateReserveBuffer(prevBP, uploadTarget);
        const dBonusBuf = curBonusBuf - prevBonusBuf;

        totalBonusBuffer += curBonusBuf;
        totalBonusBufferDelta += dBonusBuf;

        const curEffBuf = calculateEffectiveBuffer(curRealBuf, curBP, uploadTarget, {
          upload: curUp,
          download: curDown,
        }) ?? curRealBuf;

        const prevEffBuf = calculateEffectiveBuffer(prevRealBuf, prevBP, uploadTarget, {
          upload: stats.previous.upload ?? curUp,
          download: stats.previous.download ?? curDown,
        }) ?? prevRealBuf;

        totalEffectiveBuffer += curEffBuf;
        totalEffectiveBufferDelta += (curEffBuf - prevEffBuf);
      }
    }

    const totalBuffer = totalUpload - totalDownload;
    const totalBufferDelta = totalUploadDelta - totalDownloadDelta;

    const rangeLabel =
      range === "1d"
        ? "24h"
        : range === "1m"
        ? "30d"
        : range === "6h"
        ? "6h"
        : range === "1h"
        ? "1h"
        : "7d";

    return {
      totalUpload,
      totalDownload,
      totalBuffer,
      totalBonusPoints,
      totalBonusBuffer,
      totalEffectiveBuffer,
      uploadDelta: formatDeltaBytes(totalUploadDelta, settings.unitSystem),
      downloadDelta: formatDeltaBytes(totalDownloadDelta, settings.unitSystem),
      bufferDelta: formatDeltaBytes(totalBufferDelta, settings.unitSystem),
      effectiveBufferDelta: formatDeltaBytes(totalEffectiveBufferDelta, settings.unitSystem),
      bonusBufferDelta: formatDeltaBytes(totalBonusBufferDelta, settings.unitSystem),
      bonusDelta: formatDeltaNumber(totalBonusPointsDelta),
      rangeLabel,
    };
  }, [trackersWithStats, range, settings.unitSystem]);

  if (trackersWithStats.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Total Upload */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Total Upload
          </span>
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18"
              />
            </svg>
          </div>
        </div>

        <div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
            {bytesToString(summary.totalUpload, settings.unitSystem)}
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                summary.uploadDelta.isPositive
                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                  : summary.uploadDelta.isNegative
                  ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              {summary.uploadDelta.isPositive && "↑"}
              {summary.uploadDelta.isNegative && "↓"}
              {summary.uploadDelta.text}
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              ({summary.rangeLabel})
            </span>
          </div>
        </div>
      </div>

      {/* 2. Total Download */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Total Download
          </span>
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3"
              />
            </svg>
          </div>
        </div>

        <div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
            {bytesToString(summary.totalDownload, settings.unitSystem)}
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                summary.downloadDelta.isPositive
                  ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30"
                  : summary.downloadDelta.isNegative
                  ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              {summary.downloadDelta.isPositive && "↑"}
              {summary.downloadDelta.isNegative && "↓"}
              {summary.downloadDelta.text}
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              ({summary.rangeLabel})
            </span>
          </div>
        </div>
      </div>

      {/* 3. Buffer */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Buffer
          </span>
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center ${
              (settings.combineBonusAndBuffer ? summary.totalEffectiveBuffer : summary.totalBuffer) >= 0
                ? "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400"
                : "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
            }`}
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125"
              />
            </svg>
          </div>
        </div>

        <div>
          <div
            className={`text-xl sm:text-2xl font-black tracking-tight truncate ${
              (settings.combineBonusAndBuffer ? summary.totalEffectiveBuffer : summary.totalBuffer) >= 0
                ? "text-slate-900 dark:text-slate-100"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatBuffer(
              settings.combineBonusAndBuffer ? summary.totalEffectiveBuffer : summary.totalBuffer,
              settings.unitSystem
            )}
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs">
            {(() => {
              const delta = settings.combineBonusAndBuffer
                ? summary.effectiveBufferDelta
                : summary.bufferDelta;
              return (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                    delta.isPositive
                      ? "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 ring-1 ring-sky-600/20 dark:ring-sky-500/30"
                      : delta.isNegative
                      ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {delta.isPositive && "↑"}
                  {delta.isNegative && "↓"}
                  {delta.text}
                </span>
              );
            })()}
            <span className="text-xs text-slate-400 dark:text-slate-500">
              ({summary.rangeLabel})
            </span>
          </div>
        </div>
      </div>

      {/* 4. Bonus Points / Bonus Buffer */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            {settings.combineBonusAndBuffer ? "Bonus Buffer" : "Bonus Points"}
          </span>
          <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
              />
            </svg>
          </div>
        </div>

        <div>
          <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight truncate">
            {settings.combineBonusAndBuffer
              ? bytesToString(summary.totalBonusBuffer, settings.unitSystem)
              : summary.totalBonusPoints.toLocaleString()}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-1 text-xs">
            <div className="flex items-center gap-1.5">
              {settings.combineBonusAndBuffer ? (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                    summary.bonusBufferDelta.isPositive
                      ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-600/20 dark:ring-amber-500/30"
                      : summary.bonusBufferDelta.isNegative
                      ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {summary.bonusBufferDelta.isPositive && "↑"}
                  {summary.bonusBufferDelta.isNegative && "↓"}
                  {summary.bonusBufferDelta.text}
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                    summary.bonusDelta.isPositive
                      ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-600/20 dark:ring-amber-500/30"
                      : summary.bonusDelta.isNegative
                      ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {summary.bonusDelta.isPositive && "↑"}
                  {summary.bonusDelta.isNegative && "↓"}
                  {summary.bonusDelta.text}
                </span>
              )}
              <span className="text-xs text-slate-400 dark:text-slate-500">
                ({summary.rangeLabel})
              </span>
            </div>
            {settings.combineBonusAndBuffer && (
              <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate" title={`${summary.totalBonusPoints.toLocaleString()} raw bonus points`}>
                {summary.totalBonusPoints >= 1000000
                  ? `${(summary.totalBonusPoints / 1000000).toFixed(1)}M pts`
                  : summary.totalBonusPoints >= 1000
                  ? `${Math.round(summary.totalBonusPoints / 1000)}k pts`
                  : `${summary.totalBonusPoints} pts`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
