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
import type { SourceBreakdown } from "../../types/analytics";
import { SOURCE_FILL_CLASSES, SOURCE_LABELS } from "../../utils/sources";
import { calculateReserveBuffer } from "../../utils/bonusConversion";
import { trackerLabel } from "../../utils/trackers";
import { rangeLabel as formatRangeLabel } from "../../utils/ranges";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

interface FleetSummaryDeckProps {
    trackersWithStats: TrackerWithStats[];
    trackersWith7dStats?: TrackerWithStats[];
    range?: QueryRange;
    sourceBreakdown: SourceBreakdown;
}

interface DeckCardProps {
    title: React.ReactNode;
    actionOrBadge?: React.ReactNode;
    children: React.ReactNode;
}

function DeckCard({ title, actionOrBadge, children }: DeckCardProps) {
    return (
        <Card className="p-5 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {title}
                </span>
                {actionOrBadge}
            </div>
            <div>{children}</div>
        </Card>
    );
}

// The deck before its figures arrive: the same cards, grid and line heights.
export function FleetSummaryDeckSkeleton() {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }, (_, i) => (
                <DeckCard key={i} title={<Skeleton className="h-3.5 w-24" />} actionOrBadge={<Skeleton className="w-7 h-7 rounded-lg" />}>
                    {/* text-xl / sm:text-2xl headline, then the text-xs second line. */}
                    <Skeleton className="h-7 sm:h-8 w-32" />
                    <Skeleton className="mt-2 h-4 w-28" />
                </DeckCard>
            ))}
        </div>
    );
}

const NEUTRAL = "text-slate-900 dark:text-slate-100";
const NEGATIVE = "text-rose-600 dark:text-rose-400";
const EMERALD = "text-emerald-600 dark:text-emerald-400";
const INDIGO = "text-indigo-600 dark:text-indigo-400";
const AMBER = "text-amber-600 dark:text-amber-400";

interface Delta {
    isPositive?: boolean;
    isNegative?: boolean;
    text: string;
}

function deltaTone(delta: Delta, positive: string, negative = NEGATIVE): string {
    if (delta.isPositive) return positive;
    if (delta.isNegative) return negative;
    return NEUTRAL;
}

interface DeckValueProps {
    value: React.ReactNode;
    tone: string;
    label: string;
    // The second line: a bold figure followed by a caption, e.g. "1.2 TiB current".
    detail?: React.ReactNode;
    detailTone?: string;
    caption?: React.ReactNode;
}

// The headline and second line every deck card shares, so a range and
// Current read the same way: headline with its range, then the other view.
function DeckValue({ value, tone, label, detail, detailTone = "text-slate-700 dark:text-slate-200", caption }: DeckValueProps) {
    return (
        <>
            <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                <span className={tone}>{value}</span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">({label})</span>
            </div>
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                {detail != null && (
                    <>
                        <span className={`font-semibold ${detailTone}`}>{detail}</span>{" "}
                    </>
                )}
                {caption}
            </div>
        </>
    );
}

export function FleetSummaryDeck({
    trackersWithStats,
    trackersWith7dStats,
    range = "1w",
    sourceBreakdown,
}: FleetSummaryDeckProps) {
    const { settings } = useSettings();
    const isCurrent = range === "all";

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

        // A custom from/to range arrives as "", which has no preset label.
        const rangeLabel = range ? formatRangeLabel(range) : "custom";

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

    // The last 7 days, shown under the Current values.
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
        const ratio =
            uploadDelta === 0 && downloadDelta === 0 ? { ratio: 0, text: "—" } : formatRatio(uploadDelta, downloadDelta);

        return {
            ratio,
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

    const week = sevenDaySummary;
    const weekCaption = week ? "over 7d" : undefined;
    const buffer = settings.combineBonusAndBuffer ? summary.totalCombinedBuffer : summary.totalBuffer;
    const bufferDelta = settings.combineBonusAndBuffer ? summary.combinedBufferDelta : summary.bufferDelta;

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
                {isCurrent ? (
                    <DeckValue
                        value={bytesToString(summary.totalUpload, settings.unitSystem)}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={week?.uploadDelta.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.uploadDelta.text}
                        tone={deltaTone(summary.uploadDelta, EMERALD)}
                        label={summary.rangeLabel}
                        detail={bytesToString(summary.totalUpload, settings.unitSystem)}
                        caption="current"
                    />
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
                {isCurrent ? (
                    <DeckValue
                        value={bytesToString(summary.totalDownload, settings.unitSystem)}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={week?.downloadDelta.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.downloadDelta.text}
                        tone={deltaTone(summary.downloadDelta, INDIGO, NEUTRAL)}
                        label={summary.rangeLabel}
                        detail={bytesToString(summary.totalDownload, settings.unitSystem)}
                        caption="current"
                    />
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
                {isCurrent ? (
                    <DeckValue
                        value={formatBuffer(buffer, settings.unitSystem)}
                        tone={buffer >= 0 ? NEUTRAL : NEGATIVE}
                        label={summary.rangeLabel}
                        detail={week && (settings.combineBonusAndBuffer ? week.combinedBufferDelta : week.bufferDelta).text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={bufferDelta.text}
                        tone={deltaTone(bufferDelta, EMERALD)}
                        label={summary.rangeLabel}
                        detail={formatBuffer(buffer, settings.unitSystem)}
                        detailTone={buffer >= 0 ? undefined : NEGATIVE}
                        caption="current"
                    />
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
                {isCurrent ? (
                    <DeckValue
                        value={summary.globalRatio.text}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={week?.ratio.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.periodRatio.text}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={summary.globalRatio.text}
                        caption="current"
                    />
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
                {isCurrent ? (
                    <DeckValue
                        value={bytesToString(summary.totalSeedsize, settings.unitSystem)}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={week?.seedsizeDelta.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.seedsizeDelta.text}
                        tone={deltaTone(summary.seedsizeDelta, NEUTRAL)}
                        label={summary.rangeLabel}
                        detail={bytesToString(summary.totalSeedsize, settings.unitSystem)}
                        caption="current"
                    />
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
                {isCurrent ? (
                    <DeckValue
                        value={summary.totalSeeding.toLocaleString()}
                        tone={NEUTRAL}
                        label={summary.rangeLabel}
                        detail={week?.seedingDelta.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.seedingDelta.text}
                        tone={deltaTone(summary.seedingDelta, NEUTRAL)}
                        label={summary.rangeLabel}
                        detail={summary.totalSeeding.toLocaleString()}
                        caption="current"
                    />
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
                    isCurrent ? (
                        <DeckValue
                            value={bytesToString(summary.totalBonusBuffer, settings.unitSystem)}
                            tone={AMBER}
                            label={summary.rangeLabel}
                            detail={week?.bonusBufferDelta.text}
                            caption={weekCaption}
                        />
                    ) : (
                        <DeckValue
                            value={summary.bonusBufferDelta.text}
                            tone={deltaTone(summary.bonusBufferDelta, AMBER)}
                            label={summary.rangeLabel}
                            detail={bytesToString(summary.totalBonusBuffer, settings.unitSystem)}
                            detailTone="text-amber-700 dark:text-amber-300"
                            caption="current"
                        />
                    )
                ) : isCurrent ? (
                    <DeckValue
                        value={Math.round(summary.totalBonusPoints).toLocaleString()}
                        tone={AMBER}
                        label={summary.rangeLabel}
                        detail={week?.bonusDelta.text}
                        caption={weekCaption}
                    />
                ) : (
                    <DeckValue
                        value={summary.bonusDelta.text}
                        tone={deltaTone(summary.bonusDelta, AMBER)}
                        label={summary.rangeLabel}
                        detail={Math.round(summary.totalBonusPoints).toLocaleString()}
                        detailTone="text-amber-700 dark:text-amber-300"
                        caption="current"
                    />
                )}
            </DeckCard>

            {/* 8. Data Ingestion: data points stored per source */}
            <DeckCard
                title="Data Points"
                actionOrBadge={
                    <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3" />
                        </svg>
                    </div>
                }
            >
                {sourceBreakdown.total === 0 ? (
                    <DeckValue value="0" tone={NEUTRAL} label={summary.rangeLabel} caption="No data points in this range" />
                ) : (
                    <>
                        <div className="text-xl sm:text-2xl font-black tracking-tight truncate flex items-baseline gap-2">
                            <span className={NEUTRAL}>{sourceBreakdown.total.toLocaleString()}</span>
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 font-normal">
                                ({summary.rangeLabel})
                            </span>
                        </div>
                        <div className="mt-2 w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                            {sourceBreakdown.sources.map(({ source, count, percentage }) => (
                                <div
                                    key={source}
                                    className={`h-full transition-all ${SOURCE_FILL_CLASSES[source]}`}
                                    style={{ width: `${percentage}%` }}
                                    title={`${SOURCE_LABELS[source]}: ${count.toLocaleString()} (${Math.round(percentage)}%)`}
                                />
                            ))}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {sourceBreakdown.sources.map(({ source, count, percentage }) => (
                                <span
                                    key={source}
                                    title={`${count.toLocaleString()} data points`}
                                    className={`flex items-center gap-1 ${count === 0 ? "opacity-50" : ""}`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${SOURCE_FILL_CLASSES[source]}`} />
                                    {SOURCE_LABELS[source]}
                                    <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                        {Math.round(percentage)}%
                                    </span>
                                </span>
                            ))}
                        </div>
                    </>
                )}
            </DeckCard>
        </div>
    );
}
