// The metrics the tracker page can chart, and how each one is drawn. The
// metric cards double as the chart's legend: clicking one adds or removes its
// line. Custom metrics have no history, so they aren't here.

import { metricColor } from "../../utils/metricColors";

export type HistoryMetricKey =
  | "upload"
  | "download"
  | "buffer"
  | "raw_buffer"
  | "ratio"
  | "bonus_points"
  | "redeemable"
  | "potential_upload"
  | "redeemable_tokens"
  | "potential_tokens"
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
  // Line colour, as a CSS colour (see utils/metricColors).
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
  upload: { key: "upload", label: "Upload", color: metricColor("upload"), unit: "bytes", axis: "bytes" },
  download: { key: "download", label: "Download", color: metricColor("download"), unit: "bytes", axis: "bytes" },
  buffer: { key: "buffer", label: "Buffer", color: metricColor("buffer"), unit: "bytes", axis: "bytes" },
  raw_buffer: { key: "raw_buffer", label: "Raw Buffer", color: metricColor("raw_buffer"), unit: "bytes", axis: "bytes", dashed: true },
  ratio: { key: "ratio", label: "Ratio", color: metricColor("ratio"), unit: "ratio", axis: "ratio", line: true },
  required_ratio: { key: "required_ratio", label: "Req. Ratio", color: metricColor("required_ratio"), unit: "ratio", axis: "ratio", line: true, dashed: true },
  bonus_points: { key: "bonus_points", label: "Bonus Points", color: metricColor("bonus_points"), unit: "points", axis: "bonus_points" },
  // What the bonus points would buy, worked out from them (see TrackerHistoryChart).
  redeemable: { key: "redeemable", label: "Redeemable Upload", color: metricColor("redeemable"), unit: "bytes", axis: "bytes", dashed: true },
  potential_upload: { key: "potential_upload", label: "Potential Upload", color: metricColor("potential_upload"), unit: "bytes", axis: "bytes", dashed: true },
  redeemable_tokens: { key: "redeemable_tokens", label: "Redeemable Tokens", color: metricColor("redeemable_tokens"), unit: "count", axis: "tokens", dashed: true },
  potential_tokens: { key: "potential_tokens", label: "Potential Tokens", color: metricColor("potential_tokens"), unit: "count", axis: "tokens", dashed: true },
  seeding: { key: "seeding", label: "Seeding", color: metricColor("seeding"), unit: "count", axis: "seeding" },
  seedsize: { key: "seedsize", label: "Seed Size", color: metricColor("seedsize"), unit: "bytes", axis: "bytes" },
  uploads: { key: "uploads", label: "Uploads", color: metricColor("uploads"), unit: "count", axis: "uploads" },
  snatched: { key: "snatched", label: "Snatched", color: metricColor("snatched"), unit: "count", axis: "snatched" },
  tokens: { key: "tokens", label: "Tokens", color: metricColor("tokens"), unit: "count", axis: "tokens" },
  average_seedtime: { key: "average_seedtime", label: "Avg Seedtime", color: metricColor("average_seedtime"), unit: "duration", axis: "average_seedtime", line: true },
};

function isHistoryMetricKey(value: unknown): value is HistoryMetricKey {
  return typeof value === "string" && Object.hasOwn(HISTORY_METRICS, value);
}

// What the chart shows, remembered in this browser for every tracker. The
// metrics are kept in the order they were picked, which decides which axes
// get drawn.
interface HistoryChartPrefs {
  metrics: HistoryMetricKey[];
  zoomed: boolean;
  // Shade the times freeleech ran.
  freeleech: boolean;
}

export const HISTORY_CHART_DEFAULTS: HistoryChartPrefs = { metrics: ["buffer", "ratio"], zoomed: true, freeleech: true };

export function parseHistoryChartPrefs(value: unknown): HistoryChartPrefs | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.metrics)) return undefined;
  return {
    metrics: [...new Set(v.metrics.filter(isHistoryMetricKey))],
    zoomed: typeof v.zoomed === "boolean" ? v.zoomed : HISTORY_CHART_DEFAULTS.zoomed,
    freeleech: typeof v.freeleech === "boolean" ? v.freeleech : HISTORY_CHART_DEFAULTS.freeleech,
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
