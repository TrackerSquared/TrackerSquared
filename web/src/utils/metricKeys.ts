import type { StandardMetricKey } from "../types/tracker";

// The fields stored on a datapoint, which the server can filter on and clear.
// Kept free of runtime imports so node's test runner can load it.
export const STANDARD_METRIC_KEYS: readonly StandardMetricKey[] = [
  "upload",
  "download",
  "bonus_points",
  "seeding",
  "seedsize",
  "uploads",
  "snatched",
  "tokens",
  "required_ratio",
  "average_seedtime",
];

export function isStandardMetricKey(value: string): value is StandardMetricKey {
  return STANDARD_METRIC_KEYS.includes(value as StandardMetricKey);
}
