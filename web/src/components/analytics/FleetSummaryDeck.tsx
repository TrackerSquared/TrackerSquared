import { useMemo } from "react";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import {
    bytesToString,
    formatDeltaBytes,
    formatDeltaNumber,
    formatBuffer,
    formatRatio,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { calculateSourceBreakdown } from "../../api/analytics";
import type { SourceBreakdown } from "../../types/analytics";
import { SOURCE_FILL_CLASSES, SOURCE_LABELS } from "../../utils/sources";
import { calculateReserveBuffer } from "../../utils/bonusConversion";
import { trackerLabel } from "../../utils/trackers";

interface FleetSummaryDeckProps {
    trackersWithStats: TrackerWithStats[];
    trackersWith7dStats?: TrackerWithStats[];
    range?: QueryRange;
    sourceBreakdown?: SourceBreakdown | null;
}

interface DeckCardProps {
    title: string;
    actionOrBadge?: React.ReactNode;
    children: React.ReactNode;
}

function DeckCard({ title, actionOrBadge, children }: DeckCardProps) {
    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {title}
                </span>
                {actionOrBadge}
            </div>
            <div>{children}</div>
        </div>
    );
}

function MomentumBadge({
    delta,
    label = "(7d momentum)",
    variant = "emerald",
}: {
    delta: { isPositive?: boolean; isNegative?: boolean; text: string };
    label?: string;
    variant?: "emerald" | "indigo" | "amber";
}) {
    let colorClasses = "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400";
    if (delta.isPositive) {
        if (variant === "indigo") colorClasses = "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30";
        else if (variant === "amber") colorClasses = "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-600/20 dark:ring-amber-500/30";
        else colorClasses = "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30";
    } else if (delta.isNegative) {
        colorClasses = "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-600/20 dark:ring-rose-500/30";
    }

    return (
        <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${colorClasses}`}>
                {delta.isPositive && "↑"}
                {delta.isNegative && "↓"}
                {delta.text}
            </span>
            <span className="text-slate-400 dark:text-slate-500">{label}</span>
        </div>
    );
}

export function FleetSummaryDeck({
    trackersWithStats,
    trackersWith7dStats,
    range = "1w",
    sourceBreakdown,
}: FleetSummaryDeckProps) {
    const { settings } = useSettings();
    const isAllTime = range === "all";

    const summary = useMemo(() => {
        let totalUpload = 0;
        let totalDownload = 0;
        let totalUploadDelta = 0;
        let totalDownloadDelta = 0;

        let totalSeedsize = 0;
        let totalSeedsizeDelta = 0;
        let seedsizeReportingCount = 0;
        const seedsizeMissing: string[] = [];

        let totalSeeding = 0;
        let totalSeedingDelta = 0;
        let seedingReportingCount = 0;
        const seedingMissing: string[] = [];

        let totalBonusPoints = 0;
        let totalBonusPointsDelta = 0;
        let totalBonusBuffer = 0;
        let totalBonusBufferDelta = 0;
        let bpReportingCount = 0;
        const bpMissing: string[] = [];

        let totalTokens = 0;
        let tokensReportingCount = 0;

        const activeTrackers = trackersWithStats.filter((t) => t.tracker.is_active);
        const totalActive = activeTrackers.length;

        for (const { tracker, stats } of activeTrackers) {
            const trackerName = trackerLabel(tracker);

            if (stats) {
                // Universal
                if (stats.current.upload != null) totalUpload += stats.current.upload;
                if (stats.current.download != null) totalDownload += stats.current.download;
                if (stats.delta.upload != null) totalUploadDelta += stats.delta.upload;
                if (stats.delta.download != null) totalDownloadDelta += stats.delta.download;

                // Seedsize
                if (stats.current.seedsize != null && stats.current.seedsize > 0) {
                    totalSeedsize += stats.current.seedsize;
                    totalSeedsizeDelta += stats.delta.seedsize ?? 0;
                    seedsizeReportingCount++;
                } else {
                    seedsizeMissing.push(trackerName);
                }

                // Seeding Torrents
                if (stats.current.seeding != null && stats.current.seeding >= 0) {
                    totalSeeding += stats.current.seeding;
                    totalSeedingDelta += stats.delta.seeding ?? 0;
                    seedingReportingCount++;
                } else {
                    seedingMissing.push(trackerName);
                }

                // Bonus Points & Converted Buffer
                if (stats.current.bonus_points != null && stats.current.bonus_points >= 0) {
                    totalBonusPoints += stats.current.bonus_points;
                    totalBonusPointsDelta += stats.delta.bonus_points ?? 0;
                    bpReportingCount++;

                    const uploadTarget = tracker.definition?.bonus_conversion?.upload;
                    if (uploadTarget) {
                        totalBonusBuffer += calculateReserveBuffer(stats.current.bonus_points, uploadTarget);
                        if (stats.delta.bonus_points != null) {
                            totalBonusBufferDelta += calculateReserveBuffer(stats.delta.bonus_points, uploadTarget);
                        }
                    }
                } else {
                    bpMissing.push(trackerName);
                }

                // Tokens
                if (stats.current.tokens != null && stats.current.tokens > 0) {
                    totalTokens += stats.current.tokens;
                    tokensReportingCount++;
                }
            } else {
                seedsizeMissing.push(trackerName);
                seedingMissing.push(trackerName);
                bpMissing.push(trackerName);
            }
        }

        const totalBuffer = totalUpload - totalDownload;
        const totalBufferDelta = totalUploadDelta - totalDownloadDelta;
        const totalCombinedBuffer = totalBuffer + totalBonusBuffer;
        const totalCombinedBufferDelta = totalBufferDelta + totalBonusBufferDelta;

        const globalRatio = formatRatio(totalUpload, totalDownload);
        const periodRatio =
            totalDownloadDelta === 0 && totalUploadDelta === 0
                ? { ratio: 0, text: "—" }
                : formatRatio(totalUploadDelta, totalDownloadDelta);

        const rangeLabel =
            range === "1d" || range === "24h"
                ? "24h"
                : range === "1M" || range === "30d" || range === "1m"
                ? "30d"
                : range === "all"
                ? "All-Time"
                : "7d";

        return {
            totalUpload,
            totalDownload,
            totalBuffer,
            totalCombinedBuffer,
            totalBonusBuffer,
            globalRatio,
            periodRatio,
            totalSeedsize,
            seedsizeReportingCount,
            seedsizeMissing,
            totalSeeding,
            seedingReportingCount,
            seedingMissing,
            totalBonusPoints,
            bpReportingCount,
            bpMissing,
            totalTokens,
            tokensReportingCount,
            totalActive,
            uploadDelta: formatDeltaBytes(totalUploadDelta, settings.unitSystem),
            downloadDelta: formatDeltaBytes(totalDownloadDelta, settings.unitSystem),
            bufferDelta: formatDeltaBytes(totalBufferDelta, settings.unitSystem),
            combinedBufferDelta: formatDeltaBytes(totalCombinedBufferDelta, settings.unitSystem),
            bonusBufferDelta: formatDeltaBytes(totalBonusBufferDelta, settings.unitSystem),
            seedsizeDelta: formatDeltaBytes(totalSeedsizeDelta, settings.unitSystem),
            seedingDelta: formatDeltaNumber(totalSeedingDelta),
            bonusDelta: formatDeltaNumber(totalBonusPointsDelta),
            rangeLabel,
        };
    }, [trackersWithStats, range, settings.unitSystem]);

    // 7-day momentum for all-time mode
    const sevenDaySummary = useMemo(() => {
        if (!trackersWith7dStats || trackersWith7dStats.length === 0) return null;
        let uploadDelta = 0;
        let downloadDelta = 0;
        let seedsizeDelta = 0;
        let seedingDelta = 0;
        let bonusDelta = 0;
        let bonusBufferDelta = 0;

        for (const { tracker, stats } of trackersWith7dStats) {
            if (!tracker.is_active) continue;
            if (stats?.delta) {
                uploadDelta += stats.delta.upload ?? 0;
                downloadDelta += stats.delta.download ?? 0;
                seedsizeDelta += stats.delta.seedsize ?? 0;
                seedingDelta += stats.delta.seeding ?? 0;
                bonusDelta += stats.delta.bonus_points ?? 0;

                const uploadTarget = tracker.definition?.bonus_conversion?.upload;
                if (uploadTarget && stats.delta.bonus_points != null) {
                    bonusBufferDelta += calculateReserveBuffer(stats.delta.bonus_points, uploadTarget);
                }
            }
        }
        const bufferDelta = uploadDelta - downloadDelta;
        const combinedBufferDelta = bufferDelta + bonusBufferDelta;

        return {
            uploadDelta: formatDeltaBytes(uploadDelta, settings.unitSystem),
            downloadDelta: formatDeltaBytes(downloadDelta, settings.unitSystem),
            bufferDelta: formatDeltaBytes(bufferDelta, settings.unitSystem),
            combinedBufferDelta: formatDeltaBytes(combinedBufferDelta, settings.unitSystem),
            bonusBufferDelta: formatDeltaBytes(bonusBufferDelta, settings.unitSystem),
            seedsizeDelta: formatDeltaBytes(seedsizeDelta, settings.unitSystem),
            seedingDelta: formatDeltaNumber(seedingDelta),
            bonusDelta: formatDeltaNumber(bonusDelta),
        };
    }, [trackersWith7dStats, settings.unitSystem]);

    if (trackersWithStats.length === 0) return null;

    const effectiveSourceBreakdown = sourceBreakdown ?? calculateSourceBreakdown({});

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Fleet Upload */}
            <DeckCard
                title="Fleet Upload"
                actionOrBadge={
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
                        </svg>
                    </div>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span
                                className={
                                    summary.uploadDelta.isPositive
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : summary.uploadDelta.isNegative
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-slate-900 dark:text-slate-100"
                                }
                            >
                                {summary.uploadDelta.text}
                            </span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {bytesToString(summary.totalUpload, settings.unitSystem)}
                            </span>{" "}
                            all-time
                        </div>
                    </>
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                            {bytesToString(summary.totalUpload, settings.unitSystem)}
                        </div>
                        {sevenDaySummary && <MomentumBadge delta={sevenDaySummary.uploadDelta} />}
                    </>
                )}
            </DeckCard>

            {/* 2. Fleet Download */}
            <DeckCard
                title="Fleet Download"
                actionOrBadge={
                    <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
                        </svg>
                    </div>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span
                                className={
                                    summary.downloadDelta.isPositive
                                        ? "text-indigo-600 dark:text-indigo-400"
                                        : "text-slate-900 dark:text-slate-100"
                                }
                            >
                                {summary.downloadDelta.text}
                            </span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {bytesToString(summary.totalDownload, settings.unitSystem)}
                            </span>{" "}
                            all-time
                        </div>
                    </>
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                            {bytesToString(summary.totalDownload, settings.unitSystem)}
                        </div>
                        {sevenDaySummary && <MomentumBadge delta={sevenDaySummary.downloadDelta} variant="indigo" />}
                    </>
                )}
            </DeckCard>

            {/* 3. Fleet Buffer */}
            <DeckCard
                title="Buffer"
                actionOrBadge={
                    <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                            (settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer) >= 0
                                ? "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400"
                                : "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
                        }`}
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                        </svg>
                    </div>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span
                                className={
                                    (settings.combineBonusAndBuffer ? summary.combinedBufferDelta : summary.bufferDelta).isPositive
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : (settings.combineBonusAndBuffer ? summary.combinedBufferDelta : summary.bufferDelta).isNegative
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-slate-900 dark:text-slate-100"
                                }
                            >
                                {(settings.combineBonusAndBuffer ? summary.combinedBufferDelta : summary.bufferDelta).text}
                            </span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span
                                className={`font-semibold ${
                                    (settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer) >= 0
                                        ? "text-slate-700 dark:text-slate-200"
                                        : "text-rose-600 dark:text-rose-400"
                                }`}
                            >
                                {formatBuffer(settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer, settings.unitSystem)}
                            </span>{" "}
                            all-time
                        </div>
                    </>
                ) : (
                    <>
                        <div
                            className={`text-xl sm:text-2xl font-black tracking-tight truncate ${
                                (settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer) >= 0
                                    ? "text-slate-900 dark:text-slate-100"
                                    : "text-rose-600 dark:text-rose-400"
                            }`}
                        >
                            {formatBuffer(settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer, settings.unitSystem)}
                        </div>
                        {sevenDaySummary && (
                            <MomentumBadge
                                delta={settings.combineBonusAndBuffer ? sevenDaySummary.combinedBufferDelta : sevenDaySummary.bufferDelta}
                            />
                        )}
                    </>
                )}
            </DeckCard>

            {/* 4. Global Portfolio Ratio */}
            <DeckCard
                title="Fleet Ratio"
                actionOrBadge={
                    <div className="w-7 h-7 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center font-black text-xs">
                        ÷
                    </div>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate flex items-center gap-2">
                            <span>{summary.periodRatio.text}</span>
                            {summary.periodRatio.ratio >= 2.0 && (
                                <span className="text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 rounded-md border border-teal-200/60 dark:border-teal-800/60">
                                    Strong
                                </span>
                            )}
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {summary.globalRatio.text}
                            </span>{" "}
                            all-time ratio ({summary.totalActive} active trackers)
                        </div>
                    </>
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate flex items-center gap-2">
                            <span>{summary.globalRatio.text}</span>
                            {summary.globalRatio.ratio >= 2.0 && (
                                <span className="text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 rounded-md border border-teal-200/60 dark:border-teal-800/60">
                                    Strong
                                </span>
                            )}
                        </div>
                        <div className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                            {summary.totalActive} active trackers combined
                        </div>
                    </>
                )}
            </DeckCard>

            {/* 5. Total Seed Size with Coverage Badge */}
            <DeckCard
                title="Total Seed Size"
                actionOrBadge={
                    <span
                        title={
                            summary.seedsizeMissing.length > 0
                                ? `Not reported by: ${summary.seedsizeMissing.join(", ")}`
                                : "Reported by all active trackers"
                        }
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border cursor-help ${
                            summary.seedsizeReportingCount === summary.totalActive
                                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                                : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                        }`}
                    >
                        {summary.seedsizeReportingCount}/{summary.totalActive} reporting
                    </span>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span
                                className={
                                    summary.seedsizeDelta.isPositive
                                        ? "text-slate-900 dark:text-slate-100"
                                        : summary.seedsizeDelta.isNegative
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-slate-900 dark:text-slate-100"
                                }
                            >
                                {summary.seedsizeDelta.text}
                            </span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {bytesToString(summary.totalSeedsize, settings.unitSystem)}
                            </span>{" "}
                            total footprint
                        </div>
                    </>
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                            {bytesToString(summary.totalSeedsize, settings.unitSystem)}
                        </div>
                        <div className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                            {sevenDaySummary && sevenDaySummary.seedsizeDelta.text !== "0 B" ? (
                                <span className="text-slate-600 dark:text-slate-300 font-medium">
                                    {sevenDaySummary.seedsizeDelta.text} (7d momentum)
                                </span>
                            ) : (
                                <span>Disk space occupied across reporting trackers</span>
                            )}
                        </div>
                    </>
                )}
            </DeckCard>

            {/* 6. Active Seeding Swarms with Coverage Badge */}
            <DeckCard
                title="Seeding Swarms"
                actionOrBadge={
                    <span
                        title={
                            summary.seedingMissing.length > 0
                                ? `Not reported by: ${summary.seedingMissing.join(", ")}`
                                : "Reported by all active trackers"
                        }
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border cursor-help ${
                            summary.seedingReportingCount === summary.totalActive
                                ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                                : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                        }`}
                    >
                        {summary.seedingReportingCount}/{summary.totalActive} reporting
                    </span>
                }
            >
                {!isAllTime ? (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span
                                className={
                                    summary.seedingDelta.isPositive
                                        ? "text-slate-900 dark:text-slate-100"
                                        : summary.seedingDelta.isNegative
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-slate-900 dark:text-slate-100"
                                }
                            >
                                {summary.seedingDelta.text}
                            </span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {summary.totalSeeding.toLocaleString()}
                            </span>{" "}
                            total active swarms
                        </div>
                    </>
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                            {summary.totalSeeding.toLocaleString()}
                        </div>
                        <div className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                            {sevenDaySummary && sevenDaySummary.seedingDelta.text !== "0" ? (
                                <span className="text-slate-600 dark:text-slate-300 font-medium">
                                    {sevenDaySummary.seedingDelta.text} swarms (7d momentum)
                                </span>
                            ) : (
                                <span>Active seeded torrent count</span>
                            )}
                        </div>
                    </>
                )}
            </DeckCard>

            {/* 7. Bonus Points / Bonus Buffer */}
            <DeckCard
                title={settings.combineBonusAndBuffer ? "Bonus Buffer" : "Bonus Points"}
                actionOrBadge={
                    <span
                        title={
                            summary.bpMissing.length > 0
                                ? `No BP system on: ${summary.bpMissing.join(", ")}`
                                : "Reported by all active trackers"
                        }
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 cursor-help"
                    >
                        {summary.bpReportingCount}/{summary.totalActive} trackers
                    </span>
                }
            >
                {settings.combineBonusAndBuffer ? (
                    !isAllTime ? (
                        <>
                            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight truncate flex items-baseline gap-2">
                                <span
                                    className={
                                        summary.bonusBufferDelta.isPositive
                                            ? "text-amber-600 dark:text-amber-400"
                                            : summary.bonusBufferDelta.isNegative
                                            ? "text-rose-600 dark:text-rose-400"
                                            : "text-slate-900 dark:text-slate-100"
                                    }
                                >
                                    {summary.bonusBufferDelta.text}
                                </span>
                                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                    ({summary.rangeLabel})
                                </span>
                            </div>
                            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                                <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    {bytesToString(summary.totalBonusBuffer, settings.unitSystem)}
                                </span>{" "}
                                converted ({Math.round(summary.totalBonusPoints).toLocaleString()} BP)
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight truncate">
                                {bytesToString(summary.totalBonusBuffer, settings.unitSystem)}
                            </div>
                            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                                {Math.round(summary.totalBonusPoints).toLocaleString()} BP in vault
                            </div>
                            {sevenDaySummary && <MomentumBadge delta={sevenDaySummary.bonusBufferDelta} variant="amber" />}
                        </>
                    )
                ) : (
                    !isAllTime ? (
                        <>
                            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight truncate flex items-baseline gap-2">
                                <span
                                    className={
                                        summary.bonusDelta.isPositive
                                            ? "text-amber-600 dark:text-amber-400"
                                            : summary.bonusDelta.isNegative
                                            ? "text-rose-600 dark:text-rose-400"
                                            : "text-slate-900 dark:text-slate-100"
                                    }
                                >
                                    {summary.bonusDelta.text}
                                </span>
                                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                    ({summary.rangeLabel})
                                </span>
                            </div>
                            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                                <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    {Math.round(summary.totalBonusPoints).toLocaleString()}
                                </span>{" "}
                                in vault
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight truncate">
                                {Math.round(summary.totalBonusPoints).toLocaleString()}
                            </div>
                            {sevenDaySummary && <MomentumBadge delta={sevenDaySummary.bonusDelta} variant="amber" />}
                        </>
                    )
                )}
            </DeckCard>

            {/* 8. Data Ingestion: data points stored per source */}
            <DeckCard
                title="Data Points"
                actionOrBadge={
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                        {effectiveSourceBreakdown.total.toLocaleString()} Total
                    </span>
                }
            >
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {effectiveSourceBreakdown.sources.map(({ source, count }) => (
                        <span key={source} className="flex items-center gap-1">
                            <span className={`w-2 h-2 rounded-full ${SOURCE_FILL_CLASSES[source]}`}></span>
                            {SOURCE_LABELS[source]} ({count.toLocaleString()})
                        </span>
                    ))}
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                    {effectiveSourceBreakdown.sources.map(({ source, percentage }) => (
                        <div
                            key={source}
                            className={`h-full transition-all ${SOURCE_FILL_CLASSES[source]}`}
                            style={{ width: `${percentage}%` }}
                            title={`${SOURCE_LABELS[source]}: ${Math.round(percentage)}%`}
                        ></div>
                    ))}
                </div>

                <div className="mt-2 text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-between gap-2">
                    {effectiveSourceBreakdown.sources.map(({ source, percentage }) => (
                        <span key={source}>{Math.round(percentage)}% {SOURCE_LABELS[source]}</span>
                    ))}
                </div>
            </DeckCard>
        </div>
    );
}
