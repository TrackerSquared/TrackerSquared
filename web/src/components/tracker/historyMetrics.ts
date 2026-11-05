// The metrics the tracker page can chart, and how each one is drawn. The
// metric cards double as the chart's legend: clicking one adds or removes its
// line. Custom metrics have no history, so they aren't here.

export type HistoryMetricKey =
  | "upload"
  | "download"
  | "buffer"
  | "raw_buffer"
  | "ratio"
  | "bonus_points"
  | "seeding"
  | "seedsize"
  | "uploads"
  | "snatched"
  | "tokens"
  | "required_ratio"
  | "average_seedtime";

export type HistoryUnit = "bytes" | "ratio" | "count" | "points" | "duration";

export interface HistoryMetric {
  key: HistoryMetricKey;
  label: string;
  // Line colour; matches the tone of the metric's card.
  color: string;
  unit: HistoryUnit;
  // Metrics on the same axis share a scale. Bytes share one and ratios share
  // one, since comparing them is the point; every other metric gets its own,
  // so a handful of uploads isn't flattened by thousands of seeding torrents.
  axis: string;
  // Drawn as a plain line rather than a filled area.
  line?: boolean;
  dashed?: boolean;
}

export const HISTORY_METRICS: Record<HistoryMetricKey, HistoryMetric> = {
  upload: { key: "upload", label: "Upload", color: "#10b981", unit: "bytes", axis: "bytes" },
  download: { key: "download", label: "Download", color: "#6366f1", unit: "bytes", axis: "bytes" },
  buffer: { key: "buffer", label: "Buffer", color: "#0ea5e9", unit: "bytes", axis: "bytes" },
  raw_buffer: { key: "raw_buffer", label: "Raw Buffer", color: "#0284c7", unit: "bytes", axis: "bytes", dashed: true },
  ratio: { key: "ratio", label: "Ratio", color: "#a855f7", unit: "ratio", axis: "ratio", line: true },
  required_ratio: { key: "required_ratio", label: "Req. Ratio", color: "#ef4444", unit: "ratio", axis: "ratio", line: true, dashed: true },
  bonus_points: { key: "bonus_points", label: "Bonus Points", color: "#f59e0b", unit: "points", axis: "bonus_points" },
  seeding: { key: "seeding", label: "Seeding", color: "#0d9488", unit: "count", axis: "seeding" },
  seedsize: { key: "seedsize", label: "Seed Size", color: "#06b6d4", unit: "bytes", axis: "bytes" },
  uploads: { key: "uploads", label: "Uploads", color: "#8b5cf6", unit: "count", axis: "uploads" },
  snatched: { key: "snatched", label: "Snatched", color: "#f43f5e", unit: "count", axis: "snatched" },
  tokens: { key: "tokens", label: "Tokens", color: "#d97706", unit: "count", axis: "tokens" },
  average_seedtime: { key: "average_seedtime", label: "Avg Seedtime", color: "#d946ef", unit: "duration", axis: "average_seedtime", line: true },
};

export function isHistoryMetricKey(value: unknown): value is HistoryMetricKey {
  return typeof value === "string" && Object.hasOwn(HISTORY_METRICS, value);
}

// What the chart shows, remembered in this browser for every tracker. The
// metrics are kept in the order they were picked, which decides which axes
// get drawn.
export interface HistoryChartPrefs {
  metrics: HistoryMetricKey[];
  zoomed: boolean;
}

export const HISTORY_CHART_DEFAULTS: HistoryChartPrefs = { metrics: ["buffer", "ratio"], zoomed: true };

export function parseHistoryChartPrefs(value: unknown): HistoryChartPrefs | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.metrics)) return undefined;
  return {
    metrics: [...new Set(v.metrics.filter(isHistoryMetricKey))],
    zoomed: typeof v.zoomed === "boolean" ? v.zoomed : HISTORY_CHART_DEFAULTS.zoomed,
  };
}

// Adds a metric to the end of the selection, or takes it out.
export function toggleMetric(metrics: HistoryMetricKey[], key: HistoryMetricKey): HistoryMetricKey[] {
  return metrics.includes(key) ? metrics.filter((k) => k !== key) : [...metrics, key];
}

// The axes to draw, in the order their first metric was picked: the first on
// the left, the second on the right, and any others scaled but not drawn.
export function axisOrder(metrics: HistoryMetric[]): string[] {
  return [...new Set(metrics.map((m) => m.axis))];
}
