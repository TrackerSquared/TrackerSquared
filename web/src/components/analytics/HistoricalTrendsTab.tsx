import { useState, useEffect, useMemo, useCallback } from "react";
import { useUrlState } from "../../hooks/useUrlState";
import { useStoredState } from "../../hooks/useStoredState";
import { oneOfParam, storageKey } from "../../utils/viewState";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    LineChart as RechartsLineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine,
} from "recharts";
import type { TrackerWithStats, QueryRange, TrackerDataPoint } from "../../types/tracker";
import { listDataPoints } from "../../api/datapoints";
import {
    bytesToString,
    formatDate,
    formatDeltaBytes,
    formatDeltaNumber,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { getTrackerColor } from "../../api/analytics";
import { queryCache } from "../../utils/cache";
import { calculateReserveBuffer } from "../../utils/bonusConversion";
import { trackerLabel } from "../../utils/trackers";

interface HistoricalTrendsTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
    customFrom?: Date;
    customTo?: Date;
}

type TrendMetric = "upload" | "download" | "buffer" | "effective_buffer" | "seedsize" | "seeding" | "bonus_points";
type ViewMode = "fleet" | "multi";
type DataMode = "delta" | "raw";

const METRIC_PARAM = oneOfParam<TrendMetric>(["upload", "download", "buffer", "effective_buffer", "seedsize", "seeding", "bonus_points"]);
const VIEW_PARAM = oneOfParam<ViewMode>(["fleet", "multi"]);
const DATA_PARAM = oneOfParam<DataMode>(["delta", "raw"]);
const HIDDEN_KEY = storageKey("analytics", "trends_hidden_trackers");
const NO_IDS: number[] = [];
const parseIds = (v: unknown) =>
    Array.isArray(v) && v.every((id) => Number.isInteger(id)) ? (v as number[]) : undefined;

interface TimeBucketPoint {
    timestamp: number;
    dateLabel: string;
    fleet_upload: number;
    fleet_download: number;
    fleet_buffer: number;
    fleet_effective_buffer: number;
    fleet_seedsize: number;
    fleet_seeding: number;
    fleet_bonus_points: number;
    [trackerKey: string]: number | string;
}

interface TrackerSnapshot {
    upload: number | null;
    download: number | null;
    buffer: number | null;
    effective_buffer: number | null;
    seedsize: number | null;
    seeding: number | null;
    bonus_points: number | null;
}

function getBucketKey(date: Date, resolution: string): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    const h = String(date.getUTCHours()).padStart(2, "0");

    if (resolution === "1h") {
        return `${y}-${m}-${d} ${h}:00`;
    }
    if (resolution === "1w") {
        const dayOfWeek = (date.getUTCDay() + 6) % 7;
        const monday = new Date(Date.UTC(y, date.getUTCMonth(), date.getUTCDate() - dayOfWeek));
        const my = monday.getUTCFullYear();
        const mm = String(monday.getUTCMonth() + 1).padStart(2, "0");
        const md = String(monday.getUTCDate()).padStart(2, "0");
        return `W:${my}-${mm}-${md}`;
    }
    if (resolution === "1m") {
        return `${y}-${m}`;
    }
    return `${y}-${m}-${d}`;
}

function formatXAxisTick(date: Date, resolution: string): string {
    if (resolution === "1h") {
        const hour = date.getHours();
        return `${String(hour).padStart(2, "0")}:00`;
    }
    if (resolution === "1m") {
        return date.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
    }
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function HistoricalTrendsTab({
    trackersWithStats,
    range = "1w",
    customFrom,
    customTo,
}: HistoricalTrendsTabProps) {
    const { settings } = useSettings();
    const [metric, setMetric] = useUrlState("metric", METRIC_PARAM, "upload");
    const [viewMode, setViewMode] = useUrlState("view", VIEW_PARAM, "fleet");
    const [dataMode, setDataMode] = useUrlState("data", DATA_PARAM, "delta");
    // Hidden lines are a view preference, like a chart's line toggles.
    const [hiddenIds, setHiddenIds] = useStoredState(HIDDEN_KEY, NO_IDS, parseIds);
    const deselectedTrackerIds = useMemo(() => new Set(hiddenIds), [hiddenIds]);

    // Calculate time bounds for data point query
    const queryBounds = useMemo(() => {
        const to = customTo || new Date();
        let from = customFrom;
        let resolution: string;

        if (!from) {
            const now = new Date();
            if (range === "24h" || range === "1d") {
                from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
                resolution = "1h";
            } else if (range === "7d" || range === "1w") {
                from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                resolution = "1d";
            } else if (range === "1M" || range === "30d" || range === "1m") {
                from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                resolution = "1d";
            } else if (range === "all") {
                from = undefined;
                resolution = "1w";
            } else {
                from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                resolution = "1d";
            }
        } else {
            const spanMs = to.getTime() - from.getTime();
            const spanDays = spanMs / (24 * 60 * 60 * 1000);
            if (spanDays <= 2) {
                resolution = "1h";
            } else if (spanDays <= 60) {
                resolution = "1d";
            } else {
                resolution = "1w";
            }
        }

        return { from, to, resolution };
    }, [range, customFrom, customTo]);

    // Stable cache key (avoids millisecond time fluctuations from new Date())
    const cacheKey = useMemo(() => {
        const fromStr = customFrom ? customFrom.toISOString() : (range || "1w");
        const toStr = customTo ? customTo.toISOString() : "";
        return `analytics:history:${fromStr}:${toStr}:${queryBounds.resolution}`;
    }, [range, customFrom, customTo, queryBounds.resolution]);

    const [dataPoints, setDataPoints] = useState<TrackerDataPoint[]>(() => {
        return queryCache.get<TrackerDataPoint[]>(cacheKey) || [];
    });
    const [isLoading, setIsLoading] = useState(() => {
        return !queryCache.has(cacheKey);
    });
    const [error, setError] = useState<string | null>(null);

    // Fetch historical data points
    const loadHistory = useCallback(async (forceRefresh = false) => {
        if (!queryCache.has(cacheKey) || forceRefresh) {
            setIsLoading(true);
        }
        setError(null);
        try {
            const points = await listDataPoints({
                from: queryBounds.from,
                to: queryBounds.to,
                resolution: queryBounds.resolution,
                limit: 5000,
                order: "ASC",
            }, forceRefresh);
            queryCache.set(cacheKey, points, 180_000);
            setDataPoints(points);
        } catch (err: unknown) {
            console.error("Failed to load historical analytics datapoints", err);
            const msg = err instanceof Error ? err.message : "Failed to load historical data";
            setError(msg);
        } finally {
            setIsLoading(false);
        }
    }, [cacheKey, queryBounds]);

    useEffect(() => {
        let ignore = false;

        listDataPoints({
            from: queryBounds.from,
            to: queryBounds.to,
            resolution: queryBounds.resolution,
            limit: 5000,
            order: "ASC",
        })
            .then((points) => {
                if (!ignore) {
                    queryCache.set(cacheKey, points, 180_000);
                    setDataPoints(points);
                    setIsLoading(false);
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load historical analytics datapoints", err);
                    setError(err instanceof Error ? err.message : "Failed to load historical data");
                    setIsLoading(false);
                }
            });

        return () => {
            ignore = true;
        };
    }, [cacheKey, queryBounds]);

    const trackerMap = useMemo(() => {
        return new Map(trackersWithStats.map((t) => [t.tracker.id, t.tracker]));
    }, [trackersWithStats]);

    const allTrackerIds = useMemo(() => {
        return trackersWithStats.map((t) => t.tracker.id);
    }, [trackersWithStats]);

    // Initial baseline state for each tracker prior to the query start time
    const initialBaselineMap = useMemo(() => {
        const base = new Map<number, TrackerSnapshot>();
        trackersWithStats.forEach((t) => {
            if (t.stats?.previous) {
                const prev = t.stats.previous;
                const upload = prev.upload ?? null;
                const download = prev.download ?? null;
                const buffer = (upload != null && download != null) ? upload - download : null;
                const bonus_points = prev.bonus_points ?? null;
                const uploadTarget = t.tracker?.definition?.bonus_conversion?.upload;
                const bonusReserve = bonus_points != null ? calculateReserveBuffer(bonus_points, uploadTarget) : 0;
                const effective_buffer = buffer != null ? buffer + bonusReserve : null;

                base.set(t.tracker.id, {
                    upload,
                    download,
                    buffer,
                    effective_buffer,
                    seedsize: prev.seedsize ?? null,
                    seeding: prev.seeding ?? null,
                    bonus_points,
                });
            }
        });
        return base;
    }, [trackersWithStats]);

    // Compute both raw progression curve and interval delta timeline
    const { rawTimeline, deltaTimeline } = useMemo(() => {
        if (!dataPoints.length) return { rawTimeline: [], deltaTimeline: [] };

        // Group points by time bucket
        // Sort chronologically ascending
        const sorted = [...dataPoints].sort(
            (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );

        // Bucket points by timestamp interval matching backend UTC partition
        const bucketMap = new Map<string, { timestamp: number; dateLabel: string; points: TrackerDataPoint[] }>();

        sorted.forEach((dp) => {
            const date = new Date(dp.timestamp);
            const bucketKey = getBucketKey(date, queryBounds.resolution);

            if (!bucketMap.has(bucketKey)) {
                bucketMap.set(bucketKey, {
                    timestamp: date.getTime(),
                    dateLabel: formatXAxisTick(date, queryBounds.resolution),
                    points: [],
                });
            }
            bucketMap.get(bucketKey)!.points.push(dp);
        });

        // Running tracker state
        const currentTrackerState = new Map<number, TrackerSnapshot>();
        const knownTrackers = new Set<number>();

        // Pre-populate with known baseline prior to 'from'
        initialBaselineMap.forEach((val, id) => {
            currentTrackerState.set(id, { ...val });
            knownTrackers.add(id);
        });

        // Snapshot of tracker state at the end of the previous bucket (initialized to baseline)
        let previousBucketState = new Map<number, TrackerSnapshot>();
        currentTrackerState.forEach((val, id) => {
            previousBucketState.set(id, { ...val });
        });

        const rawList: TimeBucketPoint[] = [];
        const deltaList: TimeBucketPoint[] = [];

        bucketMap.forEach(({ timestamp, dateLabel, points }) => {
            // Track trackers newly seen inside this specific bucket (no prior baseline)
            const newlyAddedInBucket = new Set<number>();

            // Update latest known tracker state from datapoints in this bucket
            points.forEach((p) => {
                const trk = trackerMap.get(p.tracker_id);
                const uploadTarget = trk?.definition?.bonus_conversion?.upload;

                if (!knownTrackers.has(p.tracker_id)) {
                    // First time this tracker has ever appeared: establish its initial baseline
                    knownTrackers.add(p.tracker_id);
                    newlyAddedInBucket.add(p.tracker_id);

                    const upload = p.upload ?? null;
                    const download = p.download ?? null;
                    const buffer = (upload != null && download != null) ? upload - download : null;
                    const bonus_points = p.bonus_points ?? null;
                    const bonusReserve = bonus_points != null ? calculateReserveBuffer(bonus_points, uploadTarget) : 0;
                    const effective_buffer = buffer != null ? buffer + bonusReserve : null;

                    currentTrackerState.set(p.tracker_id, {
                        upload,
                        download,
                        buffer,
                        effective_buffer,
                        seedsize: p.seedsize ?? null,
                        seeding: p.seeding ?? null,
                        bonus_points,
                    });
                } else {
                    const current = currentTrackerState.get(p.tracker_id)!;
                    if (p.upload != null) current.upload = p.upload;
                    if (p.download != null) current.download = p.download;
                    if (current.upload != null && current.download != null) {
                        current.buffer = current.upload - current.download;
                    }
                    if (p.seedsize != null) current.seedsize = p.seedsize;
                    if (p.seeding != null) current.seeding = p.seeding;
                    if (p.bonus_points != null) current.bonus_points = p.bonus_points;

                    if (current.buffer != null) {
                        const bonusReserve = current.bonus_points != null
                            ? calculateReserveBuffer(current.bonus_points, uploadTarget)
                            : 0;
                        current.effective_buffer = current.buffer + bonusReserve;
                    }
                }
            });

            // 1. Build RAW point (cumulative progression)
            let rawFleetUpload = 0;
            let rawFleetDownload = 0;
            let rawFleetBuffer = 0;
            let rawFleetEffBuffer = 0;
            let rawFleetSeedsize = 0;
            let rawFleetSeeding = 0;
            let rawFleetBonusPoints = 0;

            const rawItem: TimeBucketPoint = {
                timestamp,
                dateLabel,
                fleet_upload: 0,
                fleet_download: 0,
                fleet_buffer: 0,
                fleet_effective_buffer: 0,
                fleet_seedsize: 0,
                fleet_seeding: 0,
                fleet_bonus_points: 0,
            };

            currentTrackerState.forEach((state, trackerId) => {
                if (state.upload != null) rawFleetUpload += state.upload;
                if (state.download != null) rawFleetDownload += state.download;
                if (state.buffer != null) rawFleetBuffer += state.buffer;
                if (state.effective_buffer != null) rawFleetEffBuffer += state.effective_buffer;
                if (state.seedsize != null) rawFleetSeedsize += state.seedsize;
                if (state.seeding != null) rawFleetSeeding += state.seeding;
                if (state.bonus_points != null) rawFleetBonusPoints += state.bonus_points;

                rawItem[`tracker_${trackerId}_upload`] = state.upload ?? 0;
                rawItem[`tracker_${trackerId}_download`] = state.download ?? 0;
                rawItem[`tracker_${trackerId}_buffer`] = state.buffer ?? 0;
                rawItem[`tracker_${trackerId}_effective_buffer`] = state.effective_buffer ?? 0;
                rawItem[`tracker_${trackerId}_seedsize`] = state.seedsize ?? 0;
                rawItem[`tracker_${trackerId}_seeding`] = state.seeding ?? 0;
                rawItem[`tracker_${trackerId}_bonus_points`] = state.bonus_points ?? 0;
            });

            rawItem.fleet_upload = rawFleetUpload;
            rawItem.fleet_download = rawFleetDownload;
            rawItem.fleet_buffer = rawFleetBuffer;
            rawItem.fleet_effective_buffer = rawFleetEffBuffer;
            rawItem.fleet_seedsize = rawFleetSeedsize;
            rawItem.fleet_seeding = rawFleetSeeding;
            rawItem.fleet_bonus_points = rawFleetBonusPoints;

            rawList.push(rawItem);

            // 2. Build DELTA point (interval changes)
            let deltaFleetUpload = 0;
            let deltaFleetDownload = 0;
            let deltaFleetEffBuffer = 0;
            let deltaFleetSeedsize = 0;
            let deltaFleetSeeding = 0;
            let deltaFleetBonusPoints = 0;

            const deltaItem: TimeBucketPoint = {
                timestamp,
                dateLabel,
                fleet_upload: 0,
                fleet_download: 0,
                fleet_buffer: 0,
                fleet_effective_buffer: 0,
                fleet_seedsize: 0,
                fleet_seeding: 0,
                fleet_bonus_points: 0,
            };

            allTrackerIds.forEach((trackerId) => {
                const curr = currentTrackerState.get(trackerId);
                const prev = previousBucketState.get(trackerId);

                // If tracker has no data yet, or was newly enrolled in this bucket: delta is 0
                if (!curr || newlyAddedInBucket.has(trackerId) || !prev) {
                    deltaItem[`tracker_${trackerId}_upload`] = 0;
                    deltaItem[`tracker_${trackerId}_download`] = 0;
                    deltaItem[`tracker_${trackerId}_buffer`] = 0;
                    deltaItem[`tracker_${trackerId}_effective_buffer`] = 0;
                    deltaItem[`tracker_${trackerId}_seedsize`] = 0;
                    deltaItem[`tracker_${trackerId}_seeding`] = 0;
                    deltaItem[`tracker_${trackerId}_bonus_points`] = 0;
                    return;
                }

                // Calculate genuine delta only when BOTH previous and current readings exist for that metric.
                // Transitioning from nil/null to a first reading establishes a baseline and must not produce a delta spike.
                const dUp = (prev.upload != null && curr.upload != null) ? Math.max(0, curr.upload - prev.upload) : 0;
                const dDown = (prev.download != null && curr.download != null) ? Math.max(0, curr.download - prev.download) : 0;
                const dBuf = (prev.upload != null && curr.upload != null && prev.download != null && curr.download != null)
                    ? (dUp - dDown)
                    : 0;
                const dEffBuf = (prev.effective_buffer != null && curr.effective_buffer != null)
                    ? (curr.effective_buffer - prev.effective_buffer)
                    : 0;
                const dSeed = (prev.seedsize != null && curr.seedsize != null)
                    ? (curr.seedsize - prev.seedsize)
                    : 0;
                const dSeeding = (prev.seeding != null && curr.seeding != null)
                    ? (curr.seeding - prev.seeding)
                    : 0;
                const dBp = (prev.bonus_points != null && curr.bonus_points != null)
                    ? (curr.bonus_points - prev.bonus_points)
                    : 0;

                deltaItem[`tracker_${trackerId}_upload`] = dUp;
                deltaItem[`tracker_${trackerId}_download`] = dDown;
                deltaItem[`tracker_${trackerId}_buffer`] = dBuf;
                deltaItem[`tracker_${trackerId}_effective_buffer`] = dEffBuf;
                deltaItem[`tracker_${trackerId}_seedsize`] = dSeed;
                deltaItem[`tracker_${trackerId}_seeding`] = dSeeding;
                deltaItem[`tracker_${trackerId}_bonus_points`] = dBp;

                deltaFleetUpload += dUp;
                deltaFleetDownload += dDown;
                deltaFleetEffBuffer += dEffBuf;
                deltaFleetSeedsize += dSeed;
                deltaFleetSeeding += dSeeding;
                deltaFleetBonusPoints += dBp;
            });

            deltaItem.fleet_upload = deltaFleetUpload;
            deltaItem.fleet_download = deltaFleetDownload;
            deltaItem.fleet_buffer = deltaFleetUpload - deltaFleetDownload;
            deltaItem.fleet_effective_buffer = deltaFleetEffBuffer;
            deltaItem.fleet_seedsize = deltaFleetSeedsize;
            deltaItem.fleet_seeding = deltaFleetSeeding;
            deltaItem.fleet_bonus_points = deltaFleetBonusPoints;

            deltaList.push(deltaItem);

            // Advance previous state for next bucket
            previousBucketState = new Map();
            currentTrackerState.forEach((val, id) => {
                previousBucketState.set(id, { ...val });
            });
        });

        return { rawTimeline: rawList, deltaTimeline: deltaList };
    }, [dataPoints, initialBaselineMap, queryBounds.resolution, trackerMap, allTrackerIds]);

    const chartData = useMemo(() => {
        return dataMode === "raw" ? rawTimeline : deltaTimeline;
    }, [dataMode, rawTimeline, deltaTimeline]);

    // Format value according to chosen metric
    const formatMetricValue = useCallback(
        (val: number | null | undefined): string => {
            if (val == null) return "—";
            if (dataMode === "delta") {
                if (metric === "upload" || metric === "download" || metric === "buffer" || metric === "effective_buffer" || metric === "seedsize") {
                    return formatDeltaBytes(val, settings.unitSystem).text;
                }
                if (metric === "seeding") {
                    return `${formatDeltaNumber(val).text} swarms`;
                }
                if (metric === "bonus_points") {
                    return formatDeltaNumber(val).text;
                }
                return String(val);
            }

            if (metric === "upload" || metric === "download" || metric === "buffer" || metric === "effective_buffer" || metric === "seedsize") {
                return bytesToString(val, settings.unitSystem);
            }
            if (metric === "seeding") {
                return `${Math.round(val).toLocaleString()} swarms`;
            }
            if (metric === "bonus_points") {
                return Math.round(val).toLocaleString();
            }
            return String(val);
        },
        [metric, dataMode, settings.unitSystem]
    );

    const formatYAxisTick = useCallback(
        (val: number): string => {
            if (metric === "upload" || metric === "download" || metric === "buffer" || metric === "effective_buffer" || metric === "seedsize") {
                return bytesToString(val, settings.unitSystem);
            }
            const abs = Math.abs(val);
            const sign = val < 0 ? "-" : "";
            if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
            if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(0)}k`;
            return String(val);
        },
        [metric, settings.unitSystem]
    );

    const metricTitle = useMemo(() => {
        const prefix = dataMode === "delta" ? "Interval Delta: " : "Cumulative: ";
        switch (metric) {
            case "upload":
                return `${prefix}Fleet Upload`;
            case "download":
                return `${prefix}Fleet Download`;
            case "buffer":
                return settings.combineBonusAndBuffer
                    ? (dataMode === "delta" ? "Interval Delta: Raw Buffer Gain" : "Raw Buffer Progression")
                    : (dataMode === "delta" ? "Interval Delta: Buffer Gain" : "Buffer Progression");
            case "effective_buffer":
                return dataMode === "delta" ? "Interval Delta: Buffer Gain" : "Buffer Progression";
            case "seedsize":
                return dataMode === "delta" ? "Interval Delta: Seed Size Growth" : "Total Seed Size Footprint";
            case "seeding":
                return dataMode === "delta" ? "Interval Delta: Active Swarms Change" : "Active Torrents In Swarms";
            case "bonus_points":
                return dataMode === "delta" ? "Interval Delta: Bonus Points Earned" : "Total Bonus Points Vault";
        }
    }, [metric, dataMode, settings.combineBonusAndBuffer]);

    const activeTrackers = useMemo(() => {
        return trackersWithStats.filter((t) => t.tracker.is_active);
    }, [trackersWithStats]);

    const toggleTracker = (trackerId: number) => {
        setHiddenIds((prevIds) => {
            const prev = new Set(prevIds);
            const next = new Set(prev);
            if (next.has(trackerId)) {
                next.delete(trackerId);
            } else {
                if (activeTrackers.length - next.size > 1) {
                    next.add(trackerId);
                }
            }
            return Array.from(next);
        });
    };

    const selectAllTrackers = () => {
        setHiddenIds(NO_IDS);
    };

    return (
        <div className="space-y-6">
            {/* Header / Metric & View Controls */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800/80 pb-4">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                            </svg>
                            <span>Fleet Timeline Analytics</span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight mt-1">
                            {metricTitle}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {dataMode === "delta"
                                ? "Interval volume changes across your fleet (downsampled per bucket)"
                                : "Cumulative progression curve across your fleet"}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* Data Mode Toggle (Delta vs Raw) */}
                        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
                            <button
                                type="button"
                                onClick={() => setDataMode("delta")}
                                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                                    dataMode === "delta"
                                        ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                }`}
                            >
                                <span className="font-mono text-xs">Δ</span>
                                <span>Delta (Interval)</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setDataMode("raw")}
                                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                                    dataMode === "raw"
                                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                }`}
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-3 2.25 2.25L15 6" />
                                </svg>
                                <span>Raw (Total)</span>
                            </button>
                        </div>

                        {/* View Mode Toggle */}
                        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode("fleet")}
                                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                                    viewMode === "fleet"
                                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                }`}
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
                                </svg>
                                Fleet Aggregate
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("multi")}
                                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                                    viewMode === "multi"
                                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                }`}
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                                </svg>
                                Multi-Tracker Lines
                            </button>
                        </div>
                    </div>
                </div>

                {/* Metric Selector Tabs */}
                <div className="flex flex-wrap items-center gap-2">
                    {[
                        { id: "upload", label: "Upload" },
                        { id: "download", label: "Download" },
                        ...(settings.combineBonusAndBuffer
                            ? [
                                { id: "effective_buffer", label: "Buffer" },
                                { id: "buffer", label: "Raw Buffer" },
                            ]
                            : [{ id: "buffer", label: "Buffer" }]),
                        { id: "seedsize", label: "Seed Size" },
                        { id: "seeding", label: "Torrents" },
                        { id: "bonus_points", label: "Bonus Points" },
                    ].map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            onClick={() => setMetric(m.id as TrendMetric)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                                metric === m.id
                                    ? "bg-blue-600 dark:bg-blue-500 text-white shadow-2xs"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                            }`}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>

                {/* Multi-Tracker Checklist (shown only in multi view mode) */}
                {viewMode === "multi" && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                                Filter Visible Trackers:
                            </span>
                            <button
                                type="button"
                                onClick={selectAllTrackers}
                                className="text-blue-600 dark:text-blue-400 hover:underline font-bold text-[11px] cursor-pointer"
                            >
                                Select All
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {activeTrackers.map(({ tracker }, idx) => {
                                const isSelected = !deselectedTrackerIds.has(tracker.id);
                                const color = getTrackerColor(idx);

                                return (
                                    <button
                                        key={tracker.id}
                                        type="button"
                                        onClick={() => toggleTracker(tracker.id)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer border ${
                                            isSelected
                                                ? "bg-slate-900 dark:bg-slate-800 text-white border-slate-900 dark:border-slate-700 shadow-2xs"
                                                : "bg-slate-50 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700/60 hover:border-slate-300 dark:hover:border-slate-600"
                                        }`}
                                    >
                                        <span
                                            className="w-2.5 h-2.5 rounded-full shrink-0"
                                            style={{ backgroundColor: color }}
                                        />
                                        <span>{trackerLabel(tracker)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* Chart Canvas Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                {isLoading ? (
                    <div className="h-96 flex flex-col items-center justify-center gap-3">
                        <div className="w-8 h-8 border-3 border-blue-600 dark:border-blue-500 border-t-transparent rounded-full animate-spin" />
                        <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">Loading historical timeline...</span>
                    </div>
                ) : error ? (
                    <div className="h-96 flex flex-col items-center justify-center gap-3 text-center p-6">
                        <div className="text-rose-600 dark:text-rose-400 font-bold text-sm">Failed to load history</div>
                        <div className="text-xs text-slate-400 dark:text-slate-500 max-w-sm">{error}</div>
                        <button
                            type="button"
                            onClick={() => loadHistory(true)}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs"
                        >
                            Retry Query
                        </button>
                    </div>
                ) : chartData.length === 0 ? (
                    <div className="h-96 flex flex-col items-center justify-center gap-3 text-center p-6">
                        <svg className="w-12 h-12 text-slate-300 dark:text-slate-700" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-3 2.25 2.25L15 6" />
                        </svg>
                        <span className="font-bold text-slate-700 dark:text-slate-300 text-sm">No historical data recorded yet</span>
                        <p className="text-xs text-slate-400 dark:text-slate-500 max-w-md">
                            As your trackers sync over time, daily metrics and fleet trends will be recorded and plotted here automatically.
                        </p>
                    </div>
                ) : (
                    <div className="h-96 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            {viewMode === "fleet" ? (
                                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="fleetAreaGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3} />
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-100 dark:text-slate-800/70" vertical={false} />
                                    <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" opacity={0.5} />
                                    <XAxis
                                        dataKey="dateLabel"
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <YAxis
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        domain={['auto', 'auto']}
                                        tickFormatter={formatYAxisTick}
                                    />
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload?.length) return null;
                                            const p = payload[0].payload as TimeBucketPoint;
                                            const val = p[`fleet_${metric}`] as number;
                                            const fullDateStr = formatDate(new Date(p.timestamp), queryBounds.resolution === "1h");

                                            return (
                                                <div className="bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-48 space-y-2 z-50">
                                                    <div className="font-semibold text-slate-300 border-b border-slate-800 pb-1.5 flex items-center justify-between gap-2">
                                                        <span>{fullDateStr}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-3 text-xs">
                                                        <span className="text-slate-400 capitalize">Fleet {metric.replace(/_/g, " ")}:</span>
                                                        <span className="font-black text-blue-400">{formatMetricValue(val)}</span>
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey={`fleet_${metric}`}
                                        name={`Fleet ${metric.replace(/_/g, " ")}`}
                                        stroke="#2563eb"
                                        strokeWidth={2.5}
                                        fillOpacity={1}
                                        baseValue={0}
                                        fill="url(#fleetAreaGradient)"
                                    />
                                </AreaChart>
                            ) : (
                                <RechartsLineChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-100 dark:text-slate-800/70" vertical={false} />
                                    <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" opacity={0.5} />
                                    <XAxis
                                        dataKey="dateLabel"
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <YAxis
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        domain={['auto', 'auto']}
                                        tickFormatter={formatYAxisTick}
                                    />
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload?.length) return null;
                                            const p = payload[0].payload as TimeBucketPoint;
                                            const fullDateStr = formatDate(new Date(p.timestamp), queryBounds.resolution === "1h");

                                            return (
                                                <div className="bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-56 space-y-2 z-50">
                                                    <div className="font-semibold text-slate-300 border-b border-slate-800 pb-1.5 flex items-center justify-between gap-2">
                                                        <span>{fullDateStr}</span>
                                                    </div>
                                                    <div className="space-y-1 max-h-48 overflow-y-auto">
                                                        {activeTrackers
                                                            .filter((t) => !deselectedTrackerIds.has(t.tracker.id))
                                                            .map(({ tracker }, idx) => {
                                                                const val = p[`tracker_${tracker.id}_${metric}`] as number | undefined;
                                                                const color = getTrackerColor(idx);

                                                                return (
                                                                    <div
                                                                        key={tracker.id}
                                                                        className="flex items-center justify-between gap-3 text-xs"
                                                                    >
                                                                        <div className="flex items-center gap-1.5 truncate">
                                                                            <span
                                                                                className="w-2 h-2 rounded-full shrink-0"
                                                                                style={{ backgroundColor: color }}
                                                                            />
                                                                            <span className="text-slate-300 truncate">
                                                                                {trackerLabel(tracker)}
                                                                            </span>
                                                                        </div>
                                                                        <span className="font-bold text-white shrink-0">
                                                                            {formatMetricValue(val)}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                    {activeTrackers
                                        .filter((t) => !deselectedTrackerIds.has(t.tracker.id))
                                        .map(({ tracker }, idx) => {
                                            const color = getTrackerColor(idx);
                                            return (
                                                <Line
                                                    key={tracker.id}
                                                    type="monotone"
                                                    dataKey={`tracker_${tracker.id}_${metric}`}
                                                    name={trackerLabel(tracker)}
                                                    stroke={color}
                                                    strokeWidth={2}
                                                    dot={false}
                                                    activeDot={{ r: 4 }}
                                                />
                                            );
                                        })}
                                </RechartsLineChart>
                            )}
                        </ResponsiveContainer>
                    </div>
                )}
            </div>
        </div>
    );
}
