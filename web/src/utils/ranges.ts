import type { QueryRange } from "../types/tracker";
import type { DashboardRangeOption } from "../types/settings";
import { dateTimeParam, oneOfParam, optionalParam, type ParamCodec } from "./viewState.ts";

export interface RangePreset {
  value: QueryRange;
  label: string;
  title: string;
}

// The quick ranges offered above stats: one list, so every page shows the
// same labels and sends the same values.
export const RANGE_PRESETS: readonly RangePreset[] = [
  { value: "1d", label: "24h", title: "Last 24 hours" },
  { value: "1w", label: "7d", title: "Last 7 days" },
  { value: "1M", label: "30d", title: "Last 30 days" },
];

// The ranges the tracker page offers. One picker sets both the "vs previous"
// deltas and the history chart's window.
export const TRACKER_RANGE_PRESETS: readonly RangePreset[] = [
  { value: "1h", label: "1h", title: "Last hour" },
  { value: "6h", label: "6h", title: "Last 6 hours" },
  ...RANGE_PRESETS,
];

// Latest values instead of a change, for pages that offer both.
export const CURRENT_PRESET = { value: "current", label: "Current", title: "Latest values" } as const;

// Unbounded range: the API's "all", shown as "Current" like the Trackers page
// so both pages name the latest cumulative values the same way.
export const CURRENT_RANGE_PRESET: RangePreset = { value: "all", label: "Current", title: "Latest values" };

// Collapses the aliases ("30d", "1m", "7d", "24h") onto the values the API
// expects, so cache keys and comparisons agree.
export function normalizeQueryRange(range?: QueryRange): QueryRange {
  if (!range) return "";
  if (range === "1m" || range === "30d") return "1M";
  if (range === "7d") return "1w";
  if (range === "24h") return "1d";
  return range;
}

// The range the default-range setting stands for. The setting stores "1m"
// for a month, which the API reads as "1M".
export function rangeFromSetting(pref: DashboardRangeOption): QueryRange {
  return normalizeQueryRange(pref);
}

export const DAY_MS = 24 * 60 * 60 * 1000;

// How many days each quick range covers, matching the API (a month is 30
// days).
const PRESET_DAYS: Partial<Record<QueryRange, number>> = { "1d": 1, "1w": 7, "1M": 30 };

// The days a quick range or its alias covers, or null for one without a
// fixed length (Current, a custom range).
export function presetRangeDays(range?: QueryRange): number | null {
  return PRESET_DAYS[normalizeQueryRange(range)] ?? null;
}

// Where a quick range starts when it ends at `now`, or undefined for one
// without a fixed length.
export function presetRangeStart(range: QueryRange | undefined, now: Date): Date | undefined {
  const days = presetRangeDays(range);
  return days == null ? undefined : new Date(now.getTime() - days * DAY_MS);
}

// Short label for a range, e.g. "7d", for use beside deltas.
export function rangeLabel(range: QueryRange): string {
  const normalized = normalizeQueryRange(range);
  if (normalized === "all") return CURRENT_RANGE_PRESET.label;
  return RANGE_PRESETS.find((p) => p.value === normalized)?.label ?? normalized;
}

// Presets with " (default)" on the one the settings default to.
export function rangePresetsWithDefault(pref: DashboardRangeOption): RangePreset[] {
  const def = rangeFromSetting(pref);
  return RANGE_PRESETS.map((p) => (p.value === def ? { ...p, title: `${p.title} (default)` } : p));
}

// The quick ranges as a URL param, e.g. ?range=1M.
export const presetRangeParam: ParamCodec<QueryRange> = oneOfParam(["1d", "1w", "1M"]);

// Analytics also offers the unbounded "Current" range.
export const analyticsRangeParam: ParamCodec<QueryRange> = oneOfParam(["1d", "1w", "1M", "all"]);

// The tracker page's ranges as a URL param.
export const trackerRangeParam: ParamCodec<QueryRange> = oneOfParam(TRACKER_RANGE_PRESETS.map((p) => p.value));

// One end of a custom range in the URL, e.g. ?from=2026-11-02T08:30, or null
// when unset. A custom range replaces the preset ?range=.
export const rangeBoundParam: ParamCodec<Date | null> = optionalParam(dateTimeParam);

// A short label for a custom range, e.g. "3 Oct – 1 Nov", or "3 Oct – now"
// without an end. The year shows only when it isn't this year; a range within
// one day shows its times.
export function customRangeLabel(from: Date, to: Date | null | undefined, now = new Date()): string {
  const day = (d: Date) =>
    d.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    });
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const end = to ?? now;
  if (from.toDateString() === end.toDateString()) return `${day(from)}, ${time(from)}–${to ? time(to) : "now"}`;
  return `${day(from)} – ${to ? day(to) : "now"}`;
}
