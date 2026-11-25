import type { Stats, TrackerWithStats } from "../../types/tracker";
import { calculateEffectiveBuffer } from "../../utils/bonusConversion.ts";
import { bufferOf as siteBuffer, bufferRatioOf } from "../../utils/buffer.ts";

// What the Trackers table shows: the latest values, or how much each one
// changed over a range.
export type TrackersView = "current" | "1d" | "1w" | "1M";

export const TRACKERS_VIEWS: readonly TrackersView[] = ["current", "1d", "1w", "1M"];

// The metric columns: each shows one number, worked out here so the cells and
// the sort always agree.
export type MetricColumn =
  | "ratio"
  | "buffer"
  | "seedsize"
  | "upload"
  | "download"
  | "seeding"
  | "avg_seedtime"
  | "bonus"
  | "tokens"
  | "uploads"
  | "snatched"
  | "required_ratio";

export const METRIC_COLUMNS: readonly MetricColumn[] = [
  "ratio", "buffer", "seedsize", "upload", "download", "seeding",
  "avg_seedtime", "bonus", "tokens", "uploads", "snatched", "required_ratio",
];

export function isMetricColumn(value: string): value is MetricColumn {
  return METRIC_COLUMNS.includes(value as MetricColumn);
}

// The Stats field behind each plain column.
const FIELDS: Record<Exclude<MetricColumn, "ratio" | "buffer">, keyof Stats> = {
  seedsize: "seedsize",
  upload: "upload",
  download: "download",
  seeding: "seeding",
  avg_seedtime: "average_seedtime",
  bonus: "bonus_points",
  tokens: "tokens",
  uploads: "uploads",
  snatched: "snatched",
  required_ratio: "required_ratio",
};

// Upload over download. Infinity when something's uploaded with nothing
// downloaded; null when either is unknown.
export function ratioOf(s: Stats): number | null {
  if (s.upload == null || s.download == null) return null;
  if (s.download === 0) return s.upload > 0 ? Infinity : 0;
  return s.upload / s.download;
}

// Buffer at the tracker's buffer ratio, with converted bonus when combineBonus is set.
function bufferOf(s: Stats, row: TrackerWithStats, combineBonus: boolean): number | null {
  const ratio = bufferRatioOf(row.tracker.definition);
  const real = siteBuffer(s.upload, s.download, ratio);
  if (real == null || !combineBonus) return real;
  const target = row.tracker.definition?.bonus_conversion?.upload;
  return calculateEffectiveBuffer(real, s.bonus_points, target, ratio, { upload: s.upload, download: s.download }) ?? real;
}

const change = (now: number | null, before: number | null) =>
  now != null && before != null && Number.isFinite(now) && Number.isFinite(before) ? now - before : null;

// A column's value for a row: the current value, or its change over the
// range. Null when it's unknown, or when either end of a change is missing.
// Buffer includes bonus points when combineBonus is set (the "combine bonus
// and buffer" setting).
export function metricValue(
  column: MetricColumn,
  row: TrackerWithStats,
  view: TrackersView,
  combineBonus: boolean
): number | null {
  const { stats } = row;
  if (!stats) return null;
  const isCurrent = view === "current";

  if (column === "ratio") {
    return isCurrent ? ratioOf(stats.current) : change(ratioOf(stats.current), ratioOf(stats.previous));
  }
  if (column === "buffer") {
    const now = bufferOf(stats.current, row, combineBonus);
    return isCurrent ? now : change(now, bufferOf(stats.previous, row, combineBonus));
  }
  const field = FIELDS[column];
  return (isCurrent ? stats.current[field] : stats.delta[field]) ?? null;
}

// Compares two values for a sort, with unknown values always last whatever
// the direction.
export function compareMetric(a: number | null, b: number | null, direction: "asc" | "desc"): number {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const diff = a < b ? -1 : 1;
  return direction === "asc" ? diff : -diff;
}
