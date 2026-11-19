import type { DataSource, StandardMetricKey, TrackerDataPoint } from "../types/tracker";
import type { BulkDataAction, DataPointKey } from "../types/datapoints";
import { datapointKey } from "./sources.ts";
import { STANDARD_METRIC_KEYS } from "./metricKeys.ts";

// Pure helpers for bulk datapoint actions: what an action will do to a set of
// rows, so the confirmation can say so and the page can apply it locally.

// Aggregated points are computed, not stored, so they can't be edited.
export function isEditable(dp: TrackerDataPoint): dp is TrackerDataPoint & { source: DataSource } {
  return dp.source !== "aggregated";
}

export function toDataPointKey(dp: TrackerDataPoint & { source: DataSource }): DataPointKey {
  return { tracker_slug: dp.tracker_slug, timestamp: dp.timestamp, source: dp.source };
}

// The rows that clearing `fields` would leave with no values at all. The
// server deletes those rows instead of keeping them empty.
export function rowsEmptiedByClear(rows: TrackerDataPoint[], fields: StandardMetricKey[]): TrackerDataPoint[] {
  return rows.filter((dp) => STANDARD_METRIC_KEYS.every((f) => fields.includes(f) || dp[f] == null));
}

// Groups of selected rows that would end up with the same tracker, time and
// source, which the server rejects with a 409. Clashes with rows that aren't
// selected can only be found by the server.
export function sourceClashes(rows: TrackerDataPoint[]): TrackerDataPoint[][] {
  const groups = new Map<string, TrackerDataPoint[]>();
  for (const dp of rows) {
    const key = `${dp.tracker_slug}_${dp.timestamp.getTime()}`;
    groups.set(key, [...(groups.get(key) ?? []), dp]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

export function countByTracker(rows: TrackerDataPoint[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const dp of rows) counts.set(dp.tracker_slug, (counts.get(dp.tracker_slug) ?? 0) + 1);
  return counts;
}

// What a successful action does to one row: its new value, or null when the
// row no longer exists.
export function applyToRow(dp: TrackerDataPoint, action: BulkDataAction): TrackerDataPoint | null {
  switch (action.action) {
    case "delete":
      return null;
    case "change_source":
      return { ...dp, source: action.source };
    case "clear_fields": {
      if (rowsEmptiedByClear([dp], action.fields).length > 0) return null;
      const cleared = { ...dp };
      for (const f of action.fields) cleared[f] = null;
      return cleared;
    }
  }
}

// Applies an action to a list, touching only the rows whose keys are in
// `affected`. Rows that no longer exist are dropped.
export function applyToList(list: TrackerDataPoint[], affected: Set<string>, action: BulkDataAction): TrackerDataPoint[] {
  const next: TrackerDataPoint[] = [];
  for (const dp of list) {
    if (!affected.has(datapointKey(dp))) {
      next.push(dp);
      continue;
    }
    const updated = applyToRow(dp, action);
    if (updated) next.push(updated);
  }
  return next;
}
