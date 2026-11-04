import type { DataSource, TrackerWithStats } from "../types/tracker";
import type {
    PortfolioShareItem,
    EfficiencyMetric,
    RatioSafetyStatus,
    HeadToHeadMetricWinner,
    SourceBreakdown,
    ShareMetric,
} from "../types/analytics";
import { bytesToString, formatBuffer, formatRatio } from "./format";
import { getTrackerColor } from "./theme";
import { DATA_SOURCES } from "./sources";
import { calculateReserveBuffer, calculateRedeemableBonus, checkExchangeLimits } from "./bonusConversion";
import { trackerLabel } from "./trackers";

export function calculatePortfolioShares(
    trackersWithStats: TrackerWithStats[],
    metric: ShareMetric,
    unitSystem?: "binary" | "decimal"
): {
    items: PortfolioShareItem[];
    total: number;
    reportingCount: number;
    totalTrackersCount: number;
    unreportedTrackers: string[];
} {
    const active = trackersWithStats.filter((t) => t.tracker.is_active);
    const totalTrackersCount = active.length;
    const items: PortfolioShareItem[] = [];
    const unreportedTrackers: string[] = [];

    let total = 0;

    active.forEach(({ tracker, stats }, index) => {
        if (!stats) {
            unreportedTrackers.push(trackerLabel(tracker));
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
                    const theoretical = calculateReserveBuffer(bpDelta, uploadConversion);
                    const limits = checkExchangeLimits({
                        upload: stats.current.upload,
                        download: stats.current.download,
                        buffer: (stats.current.upload != null && stats.current.download != null)
                            ? stats.current.upload - stats.current.download
                            : null,
                    }, uploadConversion.limits);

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
            unreportedTrackers.push(trackerLabel(tracker));
            return;
        }

        const displayVal = rawVal;
        const shareVal = Math.max(0, rawVal);

        total += shareVal;
        items.push({
            trackerId: tracker.id,
            name: tracker.name,
            abbr: trackerLabel(tracker),
            value: displayVal,
            percentage: 0,
            formattedValue: "",
            color: getTrackerColor(index),
        });
    });

    const finalItems = items
        .map((item) => {
            const shareVal = Math.max(0, item.value);
            const percentage = total > 0 ? (shareVal / total) * 100 : 0;
            let formattedValue = "";
            if (
                metric === "seedsize" ||
                metric === "seedsize_delta" ||
                metric === "upload" ||
                metric === "download" ||
                metric === "bonus_points_buffer"
            ) {
                if (metric === "upload" || metric === "download" || metric === "seedsize_delta" || metric === "bonus_points_buffer") {
                    formattedValue = item.value === 0
                        ? "0 B"
                        : item.value > 0
                        ? `+${bytesToString(item.value, unitSystem)}`
                        : `-${bytesToString(Math.abs(item.value), unitSystem)}`;
                } else {
                    formattedValue = bytesToString(item.value, unitSystem);
                }
            } else if (metric === "seeding" || metric === "seeding_delta") {
                if (metric === "seeding_delta") {
                    formattedValue = item.value === 0
                        ? "0 swarms"
                        : item.value > 0
                        ? `+${item.value.toLocaleString()} swarms`
                        : `${item.value.toLocaleString()} swarms`;
                } else {
                    formattedValue = `${item.value.toLocaleString()} swarms`;
                }
            } else if (metric === "bonus_points") {
                formattedValue = item.value === 0
                    ? "0 BP"
                    : item.value > 0
                    ? `+${Math.round(item.value).toLocaleString()} BP`
                    : `${Math.round(item.value).toLocaleString()} BP`;
            }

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

    return {
        items: finalItems,
        total,
        reportingCount: finalItems.length,
        totalTrackersCount,
        unreportedTrackers,
    };
}

export function calculateEfficiencyMetrics(
    trackersWithStats: TrackerWithStats[],
    durationDays: number = 7
): EfficiencyMetric[] {
    const days = durationDays > 0 ? durationDays : 7;

    return trackersWithStats
        .filter((t) => t.tracker.is_active)
        .map(({ tracker, stats }) => {
            const seedsize = stats?.current.seedsize ?? null;
            const seedingCount = stats?.current.seeding ?? null;
            const uploadDelta = stats?.delta.upload ?? null;
            const downloadDelta = stats?.delta.download ?? null;
            const bpDelta = stats?.delta.bonus_points ?? null;

            if (seedsize == null || seedsize <= 0) {
                return {
                    tracker,
                    seedsize: null,
                    seedingCount,
                    uploadDelta,
                    downloadDelta,
                    realBufferDelta: null,
                    bpDelta,
                    bpBufferDelta: null,
                    uploadYieldMBPerGB: null,
                    bonusBufferYieldMBPerGB: null,
                    bpYieldPerGBDay: null,
                    effectiveBufferDelta: null,
                    effectiveYieldMBPerGB: null,
                    dailyBufferPerTB: null,
                    trafficDailyPerTB: null,
                    bonusDailyPerTB: null,
                    totalDailyPerTB: null,
                    efficiencyGrade: undefined,
                    category: "untracked" as const,
                    categoryLabel: "Untracked Storage",
                };
            }

            const seedsizeGB = seedsize / 1_000_000_000;
            let uploadYieldMBPerGB: number | null = null;
            let bpYieldPerGBDay: number | null = null;

            if (uploadDelta != null && uploadDelta >= 0 && seedsizeGB > 0) {
                const uploadDeltaMB = uploadDelta / 1_000_000;
                uploadYieldMBPerGB = uploadDeltaMB / seedsizeGB;
            }

            if (bpDelta != null && bpDelta >= 0 && seedsizeGB > 0 && days > 0) {
                bpYieldPerGBDay = bpDelta / (seedsizeGB * days);
            }

            // Real Buffer Delta (Upload - Download)
            const realBufferDelta = (uploadDelta != null && downloadDelta != null)
                ? uploadDelta - downloadDelta
                : uploadDelta;

            // Bonus Buffer Delta & Conversion
            const uploadConversion = tracker.definition?.bonus_conversion?.upload;
            const bpBufferDelta = (bpDelta != null && uploadConversion != null)
                ? calculateReserveBuffer(bpDelta, uploadConversion)
                : 0;

            let bonusBufferYieldMBPerGB: number | null = null;
            if (bpBufferDelta > 0 && seedsizeGB > 0) {
                const bpBufferMB = bpBufferDelta / 1_000_000;
                bonusBufferYieldMBPerGB = bpBufferMB / seedsizeGB;
            }

            // Effective Buffer Delta
            let effectiveBufferDelta: number | null = null;
            let effectiveYieldMBPerGB: number | null = null;

            if (realBufferDelta != null || bpBufferDelta > 0) {
                effectiveBufferDelta = (realBufferDelta ?? 0) + bpBufferDelta;
                if (seedsizeGB > 0) {
                    const effectiveBufferDeltaMB = effectiveBufferDelta / 1_000_000;
                    effectiveYieldMBPerGB = effectiveBufferDeltaMB / seedsizeGB;
                }
            }

            // Return per Terabyte (Period & Normalized Daily)
            const seedsizeTB = seedsizeGB / 1000;
            let trafficPeriodPerTB: number | null = null;
            let bonusPeriodPerTB: number | null = null;
            let totalPeriodPerTB: number | null = null;
            let trafficDailyPerTB: number | null = null;
            let bonusDailyPerTB: number | null = null;
            let totalDailyPerTB: number | null = null;

            if (seedsizeTB > 0) {
                trafficPeriodPerTB = uploadDelta != null ? Math.max(0, uploadDelta / seedsizeTB) : 0;
                bonusPeriodPerTB = bpBufferDelta > 0 ? bpBufferDelta / seedsizeTB : 0;
                totalPeriodPerTB = (trafficPeriodPerTB ?? 0) + (bonusPeriodPerTB ?? 0);

                if (days > 0) {
                    trafficDailyPerTB = (trafficPeriodPerTB ?? 0) / days;
                    bonusDailyPerTB = (bonusPeriodPerTB ?? 0) / days;
                    totalDailyPerTB = (trafficDailyPerTB ?? 0) + (bonusDailyPerTB ?? 0);
                }
            }

            const dailyBufferPerTB = totalDailyPerTB;

            // Dual-Engine Quadrant Categorization (Based on Daily per TB)
            const trafficDailyGiB = (trafficDailyPerTB ?? 0) / 1_000_000_000;
            const bonusDailyGiB = (bonusDailyPerTB ?? 0) / 1_000_000_000;

            const isTrafficActive = trafficDailyGiB >= 1.5;
            const isBonusActive = bonusDailyGiB >= 0.5 || (bpYieldPerGBDay != null && bpYieldPerGBDay >= 0.2);

            let category: EfficiencyMetric["category"];
            let categoryLabel: string;

            if (isTrafficActive && isBonusActive) {
                category = "star_performer";
                categoryLabel = "Star Performer";
            } else if (isBonusActive) {
                category = "bonus_harvester";
                categoryLabel = "Bonus Harvester";
            } else if (isTrafficActive) {
                category = "swarm_mover";
                categoryLabel = "Swarm Mover";
            } else {
                category = "cold_archive";
                categoryLabel = "Cold Archive";
            }

            // Efficiency Grade (Based on total daily return per TB in GiB/TB/day)
            const totalDailyGiB = (totalDailyPerTB ?? 0) / 1_000_000_000;
            let efficiencyGrade: "A+" | "A" | "B" | "C" | "F";
            if (totalDailyGiB >= 25) efficiencyGrade = "A+";
            else if (totalDailyGiB >= 10) efficiencyGrade = "A";
            else if (totalDailyGiB >= 3) efficiencyGrade = "B";
            else if (totalDailyGiB >= 0.5) efficiencyGrade = "C";
            else efficiencyGrade = "F";

            return {
                tracker,
                seedsize,
                seedingCount,
                uploadDelta,
                downloadDelta,
                realBufferDelta,
                bpDelta,
                bpBufferDelta,
                uploadYieldMBPerGB,
                bonusBufferYieldMBPerGB,
                bpYieldPerGBDay,
                effectiveBufferDelta,
                effectiveYieldMBPerGB,
                dailyBufferPerTB,
                trafficDailyPerTB,
                bonusDailyPerTB,
                totalDailyPerTB,
                trafficPeriodPerTB,
                bonusPeriodPerTB,
                totalPeriodPerTB,
                efficiencyGrade,
                category,
                categoryLabel,
            };
        })
        .sort((a, b) => (b.totalDailyPerTB ?? -1) - (a.totalDailyPerTB ?? -1));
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

            let requiredRatio: number;
            let isAssumedRatio = false;
            let riskTier: RatioSafetyStatus["riskTier"];
            let riskTierLabel: string;

            if (rawRequiredRatio != null) {
                requiredRatio = rawRequiredRatio;
            } else {
                requiredRatio = 1.0;
                isAssumedRatio = true;
            }

            const ratioMargin = currentRatio - requiredRatio;
            const bufferToDangerBytes = requiredRatio > 0
                ? (upload / requiredRatio) - download
                : null;

            const bp = stats?.current.bonus_points ?? null;
            const uploadConversion = tracker.definition?.bonus_conversion?.upload;
            const emergencyBPReserveBytes = (bp != null && uploadConversion != null)
                ? calculateRedeemableBonus(bp, uploadConversion, {
                    upload,
                    download,
                    buffer: upload - download,
                })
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
                    riskTierLabel = isAssumedRatio
                        ? "Critical: Below 1.00 Ratio"
                        : "Critical: Below Required Ratio";
                } else {
                    riskTierLabel = "Critical: Safety Margin < 0.20";
                }
            } else if (currentRatio < 1.1 || ratioMargin < 0.5) {
                riskTier = "watch";
                if (currentRatio < 1.1) {
                    riskTierLabel = "Watch: Ratio Below 1.10";
                } else {
                    riskTierLabel = "Watch: Safety Margin < 0.50";
                }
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
                isAssumedRatio,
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

    const upA = statsA?.upload ?? 0;
    const downA = statsA?.download ?? 0;
    const bufferA = upA - downA;

    const upB = statsB?.upload ?? 0;
    const downB = statsB?.download ?? 0;
    const bufferB = upB - downB;

    const ratioA = downA > 0 ? upA / downA : upA > 0 ? 999 : 0;
    const ratioB = downB > 0 ? upB / downB : upB > 0 ? 999 : 0;

    const bpA = statsA?.bonus_points ?? null;
    const bpB = statsB?.bonus_points ?? null;
    const effBufferA = calculateReserveBuffer(bpA, a.tracker.definition?.bonus_conversion?.upload) + bufferA;
    const effBufferB = calculateReserveBuffer(bpB, b.tracker.definition?.bonus_conversion?.upload) + bufferB;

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
            label: "Net Buffer",
            valA: bufferA,
            valB: bufferB,
            textA: formatBuffer(bufferA, unitSystem),
            textB: formatBuffer(bufferB, unitSystem),
            higherIsBetter: true,
        },
        {
            key: "ratio",
            label: "Current Ratio",
            valA: ratioA,
            valB: ratioB,
            textA: formatRatio(upA, downA).text,
            textB: formatRatio(upB, downB).text,
            higherIsBetter: true,
        },
        {
            key: "upload",
            label: "Total Upload",
            valA: statsA?.upload ?? null,
            valB: statsB?.upload ?? null,
            textA: statsA?.upload != null ? bytesToString(statsA.upload, unitSystem) : "—",
            textB: statsB?.upload != null ? bytesToString(statsB.upload, unitSystem) : "—",
            higherIsBetter: true,
        },
        {
            key: "velocity",
            label: "Upload Velocity (Period)",
            valA: deltaA?.upload ?? null,
            valB: deltaB?.upload ?? null,
            textA: deltaA?.upload != null ? `+${bytesToString(deltaA.upload, unitSystem)}` : "—",
            textB: deltaB?.upload != null ? `+${bytesToString(deltaB.upload, unitSystem)}` : "—",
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
            label: "Active Torrents",
            valA: statsA?.seeding ?? null,
            valB: statsB?.seeding ?? null,
            textA: statsA?.seeding != null ? statsA.seeding.toLocaleString() : "—",
            textB: statsB?.seeding != null ? statsB.seeding.toLocaleString() : "—",
            higherIsBetter: true,
        },
        {
            key: "bonus_points",
            label: "Bonus Points Vault",
            valA: statsA?.bonus_points ?? null,
            valB: statsB?.bonus_points ?? null,
            textA: statsA?.bonus_points != null ? Math.round(statsA.bonus_points).toLocaleString() : "—",
            textB: statsB?.bonus_points != null ? Math.round(statsB.bonus_points).toLocaleString() : "—",
            higherIsBetter: true,
        },
        {
            key: "tokens",
            label: "Freeleech Tokens",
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
