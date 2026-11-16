// The colour each metric is drawn in: its chart line, its card and its chips.
// This is the only place the defaults live. A metric's colour can be changed
// by setting --metric-<key> on <html>, which is why metricColor() returns a
// CSS var() and not the hex itself.

export const METRIC_COLOR_DEFAULTS = {
    upload: "#10b981",
    download: "#6366f1",
    buffer: "#0ea5e9",
    raw_buffer: "#0284c7",
    ratio: "#a855f7",
    required_ratio: "#ef4444",
    bonus_points: "#f59e0b",
    seeding: "#0d9488",
    seedsize: "#06b6d4",
    uploads: "#8b5cf6",
    snatched: "#f43f5e",
    tokens: "#d97706",
    average_seedtime: "#d946ef",
    // Custom metrics, which have no colour of their own.
    custom: "#a855f7",
} as const;

export type MetricColorKey = keyof typeof METRIC_COLOR_DEFAULTS;

// A colour usable anywhere CSS is: a style, or an SVG stroke or fill.
export function metricColor(key: MetricColorKey): string {
    return `var(--metric-${key}, ${METRIC_COLOR_DEFAULTS[key]})`;
}
