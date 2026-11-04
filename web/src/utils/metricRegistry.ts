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
    chartColor: string
    accentColor: string
    badgeColor: string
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
        chartColor: "#10b981",
        accentColor: "emerald",
        badgeColor: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-emerald-600/20 dark:ring-emerald-500/30 border-emerald-200 dark:border-emerald-800/60",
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
        chartColor: "#6366f1",
        accentColor: "indigo",
        badgeColor: "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 ring-indigo-600/20 dark:ring-indigo-500/30 border-indigo-200 dark:border-indigo-800/60",
        formatValue: (val) => (val != null ? bytesToString(val) : "—"),
        formatDelta: (delta) => (delta != null ? formatDeltaBytes(delta) : { text: "0 B", isPositive: false, isNegative: false, isZero: true }),
    },
    buffer: {
        key: "buffer",
        label: "Buffer",
        shortLabel: "Buffer",
        description: "Net traffic surplus (Upload minus Download)",
        category: "traffic",
        unit: "bytes",
        isDerived: true,
        chartGroup: "traffic",
        chartColor: "#0ea5e9",
        accentColor: "sky",
        badgeColor: "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 ring-sky-600/20 dark:ring-sky-500/30 border-sky-200 dark:border-sky-800/60",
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
        chartColor: "#a855f7",
        accentColor: "purple",
        badgeColor: "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 ring-purple-600/20 dark:ring-purple-500/30 border-purple-200 dark:border-purple-800/60",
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
        chartColor: "#f59e0b",
        accentColor: "amber",
        badgeColor: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-amber-600/20 dark:ring-amber-500/30 border-amber-200 dark:border-amber-800/60",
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
        chartColor: "#0d9488",
        accentColor: "teal",
        badgeColor: "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 ring-teal-600/20 dark:ring-teal-500/30 border-teal-200 dark:border-teal-800/60",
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
        chartColor: "#06b6d4",
        accentColor: "cyan",
        badgeColor: "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-400 ring-cyan-600/20 dark:ring-cyan-500/30 border-cyan-200 dark:border-cyan-800/60",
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
        chartColor: "#8b5cf6",
        accentColor: "violet",
        badgeColor: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400 ring-violet-600/20 dark:ring-violet-500/30 border-violet-200 dark:border-violet-800/60",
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
        chartColor: "#f43f5e",
        accentColor: "rose",
        badgeColor: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-rose-600/20 dark:ring-rose-500/30 border-rose-200 dark:border-rose-800/60",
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
        chartColor: "#f59e0b",
        accentColor: "amber",
        badgeColor: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-amber-600/20 dark:ring-amber-500/30 border-amber-200 dark:border-amber-800/60",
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
        chartColor: "#ef4444",
        accentColor: "rose",
        badgeColor: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-rose-600/20 dark:ring-rose-500/30 border-rose-200 dark:border-rose-800/60",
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
        chartColor: "#8b5cf6",
        accentColor: "violet",
        badgeColor: "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400 ring-violet-600/20 dark:ring-violet-500/30 border-violet-200 dark:border-violet-800/60",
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

