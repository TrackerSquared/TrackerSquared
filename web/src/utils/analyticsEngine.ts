import type { DataSource, TrackerWithStats } from "../types/tracker";
import type {
    PortfolioShareItem,
    PortfolioUnreportedTracker,
    RatioSafetyStatus,
    HeadToHeadMetricWinner,
    SourceBreakdown,
    ShareMetric,
} from "../types/analytics";
import { bytesToString, formatBuffer, formatDeltaBytes, formatDeltaNumber, formatRatio } from "./format.ts";
import { trackerColors } from "./theme.ts";
import { DATA_SOURCES } from "./sources.ts";
import { calculateEffectiveBuffer, calculateReserveBuffer, calculateRedeemableBonus, checkExchangeLimits } from "./bonusConversion.ts";
import { trackerLabel } from "./trackers.ts";
import { bufferOf, bufferRatioOf, uploadAsBuffer } from "./buffer.ts";

// Share metrics that measure a change over the range rather than a level.
const DELTA_SHARE_METRICS: ReadonlySet<ShareMetric> = new Set([
    "upload", "download", "bonus_points", "bonus_points_buffer", "seedsize_delta", "seeding_delta",
]);

// One portfolio value as shown in the list, tooltip and total: changes are
// signed ("+1.2 TiB"), levels are not ("4.8 TiB").
export function formatShareValue(value: number, metric: ShareMetric, unitSystem?: "binary" | "decimal"): string {
    const isDelta = DELTA_SHARE_METRICS.has(metric);
    switch (metric) {
        case "upload":
        case "download":
        case "bonus_points_buffer":
        case "seedsize_delta":
        case "seedsize":
            return isDelta ? formatDeltaBytes(value, unitSystem).text : bytesToString(value, unitSystem);
        case "seeding":
            return `${value.toLocaleString()} torrents`;
        case "seeding_delta":
            return `${formatDeltaNumber(value).text} torrents`;
        case "bonus_points":
            return `${formatDeltaNumber(Math.round(value)).text} BP`;
    }
}

export function calculatePortfolioShares(
    trackersWithStats: TrackerWithStats[],
    metric: ShareMetric,
    unitSystem?: "binary" | "decimal"
): {
    items: PortfolioShareItem[];
    total: number;
    reportingCount: number;
    totalTrackersCount: number;
    unreportedTrackers: PortfolioUnreportedTracker[];
} {
    const active = trackersWithStats.filter((t) => t.tracker.is_active);
    const totalTrackersCount = active.length;
    const items: PortfolioShareItem[] = [];
    const unreportedTrackers: PortfolioUnreportedTracker[] = [];
    const unreported = (tracker: TrackerWithStats["tracker"]) =>
        unreportedTrackers.push({ name: tracker.name, abbr: trackerLabel(tracker), slug: tracker.slug });

    let total = 0;

    const colors = trackerColors(trackersWithStats.map((t) => t.tracker));
    active.forEach(({ tracker, stats }) => {
        if (!stats) {
            unreported(tracker);
            return;
        }

        let rawVal: number | null = null;
        let isSupported = true;

        if (metric === "upload") {
            rawVal = stats.delta.upload ?? null;
        } else if (metric === "download") {
            rawVal = stats.delta.download ?? null;
        } else if (metric === "bonus_points") {
            isSupported = tracker.definition?.metrics?.includes("bonus_points") ?? true;
            rawVal = stats.delta.bonus_points ?? null;
        } else if (metric === "bonus_points_buffer") {
            const uploadConversion = tracker.definition?.bonus_conversion?.upload;
            isSupported = uploadConversion != null;
            if (isSupported && uploadConversion) {
                const bpDelta = stats.delta.bonus_points ?? null;
                if (bpDelta != null) {
                    // Points earned, as buffer at the site's buffer ratio, within its limit.
                    const ratio = bufferRatioOf(tracker.definition);
                    const theoretical = uploadAsBuffer(calculateReserveBuffer(bpDelta, uploadConversion), ratio);
                    const limits = checkExchangeLimits({
                        upload: stats.current.upload,
                        download: stats.current.download,
                    }, uploadConversion.limits, ratio);

                    if (limits.isBlocked) {
                        rawVal = 0;
                    } else if (limits.bufferHeadroom != null) {
                        rawVal = Math.min(theoretical, limits.bufferHeadroom);
                    } else {
                        rawVal = theoretical;
                    }
                } else {
                    rawVal = null;
                }
            } else {
                rawVal = null;
            }
        } else if (metric === "seedsize") {
            isSupported = tracker.definition?.metrics?.includes("seedsize") ?? true;
            rawVal = stats.current.seedsize ?? null;
        } else if (metric === "seedsize_delta") {
            isSupported = tracker.definition?.metrics?.includes("seedsize") ?? true;
            rawVal = stats.delta.seedsize ?? null;
        } else if (metric === "seeding") {
            isSupported = tracker.definition?.metrics?.includes("seeding") ?? true;
            rawVal = stats.current.seeding ?? null;
        } else if (metric === "seeding_delta") {
            isSupported = tracker.definition?.metrics?.includes("seeding") ?? true;
            rawVal = stats.delta.seeding ?? null;
        }

        if (!isSupported || rawVal == null) {
            unreported(tracker);
            return;
        }

        const displayVal = rawVal;
        const shareVal = Math.max(0, rawVal);

        total += shareVal;
        items.push({
            name: tracker.name,
            abbr: trackerLabel(tracker),
            slug: tracker.slug,
            value: displayVal,
            percentage: 0,
            formattedValue: "",
            color: colors.get(tracker.slug)!,
        });
    });

    const finalItems = items
        .map((item) => {
            const shareVal = Math.max(0, item.value);
            const percentage = total > 0 ? (shareVal / total) * 100 : 0;
            const formattedValue = formatShareValue(item.value, metric, unitSystem);

            return {
                ...item,
                percentage,
                formattedValue,
            };
        })
        .sort((a, b) => {
            if (b.value !== a.value) {
                return b.value - a.value;
            }
            return a.name.localeCompare(b.name);
        });
    unreportedTrackers.sort((a, b) => a.name.localeCompare(b.name));

    return {
        items: finalItems,
        total,
        reportingCount: finalItems.length,
        totalTrackersCount,
        unreportedTrackers,
    };
}

export function calculateRatioSafety(
    trackersWithStats: TrackerWithStats[]
): RatioSafetyStatus[] {
    const now = Date.now();

    return trackersWithStats
        // A tracker with no data yet would otherwise look like a 0.00 ratio emergency.
        .filter((t) => t.tracker.is_active && t.stats !== null)
        .map(({ tracker, stats, sources }) => {
            const upload = stats?.current.upload ?? 0;
            const download = stats?.current.download ?? 0;
            const rawRequiredRatio = stats?.current.required_ratio;

            const ratioResult = formatRatio(upload, download);
            const currentRatio = ratioResult.ratio;

            let riskTier: RatioSafetyStatus["riskTier"];
            let riskTierLabel: string;

            // The danger line: the required ratio when the tracker reports
            // one, otherwise the site's buffer ratio from its definition.
            const bufferRatio = bufferRatioOf(tracker.definition);
            const ratioSource: RatioSafetyStatus["ratioSource"] = rawRequiredRatio != null ? "tracker" : "definition";
            const requiredRatio = rawRequiredRatio ?? bufferRatio;

            const ratioMargin = currentRatio - requiredRatio;
            const bufferToDangerBytes = requiredRatio > 0 ? bufferOf(upload, download, requiredRatio) : null;

            const bp = stats?.current.bonus_points ?? null;
            const uploadConversion = tracker.definition?.bonus_conversion?.upload;
            // Upload the points can buy now; the store's limit is on buffer at the buffer ratio.
            const emergencyBPReserveBytes = (bp != null && uploadConversion != null)
                ? calculateRedeemableBonus(bp, uploadConversion, bufferRatio, { upload, download })
                : null;

            if (download === 0) {
                if (upload > 0) {
                    riskTier = "fortified";
                    riskTierLabel = "Fortified: Zero Download";
                } else {
                    riskTier = "watch";
                    riskTierLabel = "Watch: No Activity Yet";
                }
            } else if (currentRatio < requiredRatio || ratioMargin < 0.2) {
                riskTier = "critical";
                if (currentRatio < requiredRatio) {
                    riskTierLabel = ratioSource === "definition"
                        ? `Critical: Below Buffer Ratio (${requiredRatio.toFixed(2)})`
                        : "Critical: Below Required Ratio";
                } else {
                    riskTierLabel = "Critical: Safety Margin < 0.20";
                }
            } else if (ratioMargin < 0.5) {
                riskTier = "watch";
                riskTierLabel = "Watch: Safety Margin < 0.50";
            } else {
                riskTier = "fortified";
                riskTierLabel = "Fortified: Healthy Safety Margin";
            }

            const lastSyncTime = new Date(tracker.last_sync).getTime();
            const daysSinceLastSync = !isNaN(lastSyncTime) && lastSyncTime > 0
                ? Math.floor((now - lastSyncTime) / (1000 * 60 * 60 * 24))
                : 999;

            const isStale = daysSinceLastSync >= 14;

            return {
                tracker,
                sources,
                currentRatio,
                requiredRatio,
                ratioSource,
                ratioMargin,
                bufferToDangerBytes,
                emergencyBPReserveBytes,
                riskTier,
                riskTierLabel,
                daysSinceLastSync,
                isStale,
            };
        })
        .sort((a, b) => {
            const rank = { critical: 0, watch: 1, fortified: 2 };
            return rank[a.riskTier] - rank[b.riskTier];
        });
}

export function calculateHeadToHead(
    a: TrackerWithStats,
    b: TrackerWithStats,
    unitSystem?: "binary" | "decimal"
): HeadToHeadMetricWinner[] {
    const statsA = a.stats?.current;
    const statsB = b.stats?.current;
    const deltaA = a.stats?.delta;
    const deltaB = b.stats?.delta;

    // Each tracker's buffer at its own buffer ratio.
    const ratioOfA = bufferRatioOf(a.tracker.definition);
    const ratioOfB = bufferRatioOf(b.tracker.definition);

    const upA = statsA?.upload ?? 0;
    const downA = statsA?.download ?? 0;
    const bufferA = bufferOf(upA, downA, ratioOfA) ?? 0;

    const upB = statsB?.upload ?? 0;
    const downB = statsB?.download ?? 0;
    const bufferB = bufferOf(upB, downB, ratioOfB) ?? 0;

    const ratioA = downA > 0 ? upA / downA : upA > 0 ? 999 : 0;
    const ratioB = downB > 0 ? upB / downB : upB > 0 ? 999 : 0;

    const bpA = statsA?.bonus_points ?? null;
    const bpB = statsB?.bonus_points ?? null;
    // Same rule as the leaderboard table, so both show the same figure.
    const effBufferA = calculateEffectiveBuffer(bufferA, bpA, a.tracker.definition?.bonus_conversion?.upload, ratioOfA, { upload: upA, download: downA }) ?? bufferA;
    const effBufferB = calculateEffectiveBuffer(bufferB, bpB, b.tracker.definition?.bonus_conversion?.upload, ratioOfB, { upload: upB, download: downB }) ?? bufferB;

    const metrics: Array<{
        key: string;
        label: string;
        valA: number | null;
        valB: number | null;
        textA: string;
        textB: string;
        higherIsBetter: boolean;
    }> = [
        {
            key: "effective_buffer",
            label: "Effective Buffer",
            valA: effBufferA,
            valB: effBufferB,
            textA: formatBuffer(effBufferA, unitSystem),
            textB: formatBuffer(effBufferB, unitSystem),
            higherIsBetter: true,
        },
        {
            key: "buffer",
            label: "Buffer",
            valA: bufferA,
            valB: bufferB,
            textA: formatBuffer(bufferA, unitSystem),
            textB: formatBuffer(bufferB, unitSystem),
            higherIsBetter: true,
        },
        {
            key: "ratio",
            label: "Ratio",
            valA: ratioA,
            valB: ratioB,
            textA: formatRatio(upA, downA).text,
            textB: formatRatio(upB, downB).text,
            higherIsBetter: true,
        },
        {
            key: "upload",
            label: "Upload",
            valA: statsA?.upload ?? null,
            valB: statsB?.upload ?? null,
            textA: statsA?.upload != null ? bytesToString(statsA.upload, unitSystem) : "—",
            textB: statsB?.upload != null ? bytesToString(statsB.upload, unitSystem) : "—",
            higherIsBetter: true,
        },
        {
            key: "velocity",
            label: "Upload over range",
            valA: deltaA?.upload ?? null,
            valB: deltaB?.upload ?? null,
            textA: formatDeltaBytes(deltaA?.upload, unitSystem).text,
            textB: formatDeltaBytes(deltaB?.upload, unitSystem).text,
            higherIsBetter: true,
        },
        {
            key: "seedsize",
            label: "Seed Size",
            valA: statsA?.seedsize ?? null,
            valB: statsB?.seedsize ?? null,
            textA: statsA?.seedsize != null ? bytesToString(statsA.seedsize, unitSystem) : "—",
            textB: statsB?.seedsize != null ? bytesToString(statsB.seedsize, unitSystem) : "—",
            higherIsBetter: true,
        },
        {
            key: "seeding",
            label: "Torrents",
            valA: statsA?.seeding ?? null,
            valB: statsB?.seeding ?? null,
            textA: statsA?.seeding != null ? statsA.seeding.toLocaleString() : "—",
            textB: statsB?.seeding != null ? statsB.seeding.toLocaleString() : "—",
            higherIsBetter: true,
        },
        {
            key: "bonus_points",
            label: "Bonus Points",
            valA: statsA?.bonus_points ?? null,
            valB: statsB?.bonus_points ?? null,
            textA: statsA?.bonus_points != null ? Math.round(statsA.bonus_points).toLocaleString() : "—",
            textB: statsB?.bonus_points != null ? Math.round(statsB.bonus_points).toLocaleString() : "—",
            higherIsBetter: true,
        },
        {
            key: "tokens",
            label: "Tokens",
            valA: statsA?.tokens ?? null,
            valB: statsB?.tokens ?? null,
            textA: statsA?.tokens != null ? statsA.tokens.toLocaleString() : "—",
            textB: statsB?.tokens != null ? statsB.tokens.toLocaleString() : "—",
            higherIsBetter: true,
        },
    ];

    return metrics.map((m) => {
        let winner: HeadToHeadMetricWinner["winner"] = "none";
        if (m.valA != null && m.valB != null) {
            if (m.valA === m.valB) {
                winner = "tie";
            } else if (m.higherIsBetter) {
                winner = m.valA > m.valB ? "A" : "B";
            } else {
                winner = m.valA < m.valB ? "A" : "B";
            }
        } else if (m.valA != null && m.valB == null) {
            winner = "A";
        } else if (m.valA == null && m.valB != null) {
            winner = "B";
        }

        return {
            key: m.key,
            label: m.label,
            valA: m.valA,
            valB: m.valB,
            textA: m.textA,
            textB: m.textB,
            winner,
        };
    });
}

export function calculateSourceBreakdown(counts: Partial<Record<DataSource, number>>): SourceBreakdown {
    const total = DATA_SOURCES.reduce((sum, source) => sum + (counts[source] ?? 0), 0);
    return {
        total,
        sources: DATA_SOURCES.map((source) => {
            const count = counts[source] ?? 0;
            return { source, count, percentage: total > 0 ? (count / total) * 100 : 0 };
        }),
    };
}
