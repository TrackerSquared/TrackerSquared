import type { MetricKey, Tracker } from "../types/tracker"
import { bytesToString, formatBuffer, formatDeltaBytes, formatDeltaNumber, formatDeltaRatio, formatDuration, formatDeltaDuration } from "./format"

export interface MetricConfig {
    key: MetricKey
    label: string
    shortLabel: string
    description: string
    category: "traffic" | "ratio" | "economy" | "activity"
    unit: "bytes" | "ratio" | "points" | "count"
    isDerived?: boolean
    chartGroup: "traffic" | "activity"
    formatValue: (val: number | null | undefined) => string
    formatDelta: (delta: number | null | undefined) => { text: string; isPositive: boolean; isNegative: boolean; isZero: boolean }
}

export const METRIC_REGISTRY: Record<MetricKey, MetricConfig> = {
    upload: {
        key: "upload",
        label: "Upload",
        shortLabel: "Up",
        description: "Total amount of data uploaded",
        category: "traffic",
        unit: "bytes",
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? bytesToString(val) : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaBytes(delta) : { text: "0 B", isPositive: false, isNegative: false, isZero: true }),
    },
    download: {
        key: "download",
        label: "Download",
        shortLabel: "Down",
        description: "Total amount of data downloaded",
        category: "traffic",
        unit: "bytes",
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? bytesToString(val) : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaBytes(delta) : { text: "0 B", isPositive: false, isNegative: false, isZero: true }),
    },
    buffer: {
        key: "buffer",
        label: "Buffer",
        shortLabel: "Buffer",
        description: "Download headroom: upload ÷ buffer ratio − download",
        category: "traffic",
        unit: "bytes",
        isDerived: true,
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? formatBuffer(val) : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaBytes(delta) : { text: "0 B", isPositive: false, isNegative: false, isZero: true }),
    },
    ratio: {
        key: "ratio",
        label: "Ratio",
        shortLabel: "Ratio",
        description: "Sharing ratio (Upload divided by Download)",
        category: "ratio",
        unit: "ratio",
        isDerived: true,
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? (val === Infinity ? "∞" : val.toFixed(2)) : "—"),
        formatDelta: (delta) => {
            if (delta == null || !Number.isFinite(delta) || delta === 0) {
                return { text: "±0.00", isPositive: false, isNegative: false, isZero: true }
            }
            if (delta > 0) {
                return { text: `+${delta.toFixed(2)}`, isPositive: true, isNegative: false, isZero: false }
            }
            return { text: delta.toFixed(2), isPositive: false, isNegative: true, isZero: false }
        },
    },
    bonus_points: {
        key: "bonus_points",
        label: "Bonus Points",
        shortLabel: "Bonus",
        description: "Accumulated tracker seedbonus points",
        category: "economy",
        unit: "points",
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? val.toLocaleString() : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaNumber(delta) : { text: "0", isPositive: false, isNegative: false, isZero: true }),
    },
    seeding: {
        key: "seeding",
        label: "Seeding",
        shortLabel: "Seeds",
        description: "Number of active torrents currently seeding",
        category: "activity",
        unit: "count",
        chartGroup: "activity",
        formatValue: (val) => (val != null ? `${val.toLocaleString()} torrents` : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaNumber(delta) : { text: "0", isPositive: false, isNegative: false, isZero: true }),
    },
    seedsize: {
        key: "seedsize",
        label: "Seed Size",
        shortLabel: "Size",
        description: "Total size of active torrents currently seeding",
        category: "activity",
        unit: "bytes",
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? bytesToString(val) : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaBytes(delta) : { text: "0 B", isPositive: false, isNegative: false, isZero: true }),
    },
    uploads: {
        key: "uploads",
        label: "Torrents Uploaded",
        shortLabel: "Uploads",
        description: "Total number of torrents uploaded by user",
        category: "activity",
        unit: "count",
        chartGroup: "activity",
        formatValue: (val) => (val != null ? `${val.toLocaleString()} torrents` : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaNumber(delta) : { text: "0", isPositive: false, isNegative: false, isZero: true }),
    },
    snatched: {
        key: "snatched",
        label: "Torrents Snatched",
        shortLabel: "Snatched",
        description: "Total number of torrents downloaded or snatched",
        category: "activity",
        unit: "count",
        chartGroup: "activity",
        formatValue: (val) => (val != null ? `${val.toLocaleString()} torrents` : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaNumber(delta) : { text: "0", isPositive: false, isNegative: false, isZero: true }),
    },
    tokens: {
        key: "tokens",
        label: "Freeleech Tokens",
        shortLabel: "Tokens",
        description: "Available freeleech or bonus tokens",
        category: "economy",
        unit: "points",
        chartGroup: "activity",
        formatValue: (val) => (val != null ? `${val.toLocaleString()} tokens` : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaNumber(delta) : { text: "0", isPositive: false, isNegative: false, isZero: true }),
    },
    required_ratio: {
        key: "required_ratio",
        label: "Required Ratio",
        shortLabel: "Req. Ratio",
        description: "Minimum required sharing ratio",
        category: "ratio",
        unit: "ratio",
        chartGroup: "traffic",
        formatValue: (val) => (val != null ? val.toFixed(2) : "—"),
        formatDelta: (delta) => formatDeltaRatio(delta),
    },
    average_seedtime: {
        key: "average_seedtime",
        label: "Avg Seedtime",
        shortLabel: "Seedtime",
        description: "Average seed time across active torrents",
        category: "activity",
        unit: "count",
        chartGroup: "activity",
        formatValue: (val) => formatDuration(val),
        formatDelta: (delta) => formatDeltaDuration(delta),
    },
}

export function isMetricSupportedByTracker(tracker: Tracker | null | undefined, metric: MetricKey): boolean {
    if (!tracker) return false
    // Universal derived metrics and base traffic always supported
    if (metric === "buffer" || metric === "ratio" || metric === "upload" || metric === "download") {
        return true
    }
    const metrics = tracker.definition?.metrics
    if (!metrics || metrics.length === 0) {
        return metric === "bonus_points"
    }
    return metrics.includes(metric)
}

export function getTrackerAvailableMetrics(tracker: Tracker | null | undefined): MetricConfig[] {
    if (!tracker) return [METRIC_REGISTRY.upload, METRIC_REGISTRY.download, METRIC_REGISTRY.ratio, METRIC_REGISTRY.buffer]
    return Object.values(METRIC_REGISTRY).filter((m) => isMetricSupportedByTracker(tracker, m.key))
}

