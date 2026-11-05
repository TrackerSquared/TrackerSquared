// Which summary cards show, and in what order. Stored in the widget's options
// as `metrics: [{ key, shown }]`, every metric listed once, most wanted first.

export const SUMMARY_METRICS = ["buffer", "upload", "download", "bonus", "ratio", "seedsize", "seeding", "seedtime"] as const;
export type SummaryMetric = (typeof SUMMARY_METRICS)[number];

export interface SummaryMetricChoice {
  key: SummaryMetric;
  shown: boolean;
}

export interface SummaryOptions {
  metrics: SummaryMetricChoice[];
}

const isMetric = (v: unknown): v is SummaryMetric => typeof v === "string" && (SUMMARY_METRICS as readonly string[]).includes(v);

// Reads stored options. Unknown or repeated metrics are dropped, and any
// metric missing (e.g. one added since) goes at the end, shown.
export function parseSummaryOptions(raw: Record<string, unknown> | undefined): SummaryOptions {
  const seen = new Set<SummaryMetric>();
  const metrics: SummaryMetricChoice[] = [];
  const stored = Array.isArray(raw?.metrics) ? raw.metrics : [];
  for (const entry of stored) {
    if (typeof entry !== "object" || entry === null) continue;
    const { key, shown } = entry as Record<string, unknown>;
    if (!isMetric(key) || seen.has(key)) continue;
    seen.add(key);
    metrics.push({ key, shown: shown !== false });
  }
  for (const key of SUMMARY_METRICS) {
    if (!seen.has(key)) metrics.push({ key, shown: true });
  }
  return { metrics };
}

// The metrics to show, in order.
export function shownMetrics(options: SummaryOptions): SummaryMetric[] {
  return options.metrics.filter((m) => m.shown).map((m) => m.key);
}
