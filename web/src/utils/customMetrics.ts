import type { CustomMetricDef, Definition } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { bytesToString, formatDuration } from "./format.ts";

// The custom metrics a definition declares, keyed by metric key. The server
// rejects a step that reads a metric the definition doesn't declare.
export function customMetricDefs(definition?: Definition): Record<string, CustomMetricDef> {
  return definition?.custom_metrics ?? {};
}

// The metric's name from the definition, or one made from its key when the
// definition doesn't give one (or doesn't declare the metric at all).
export function customMetricLabel(key: string, def?: CustomMetricDef): string {
  return def?.name ?? formatCustomMetricLabel(key);
}

// "titlesUploaded" or "titles_uploaded" -> "Titles Uploaded".
function formatCustomMetricLabel(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatCustomMetricValue(val: unknown, type?: string, unitSystem?: UnitSystemOption): string {
  if (val == null || val === "") return "—";

  const normalizedType = type?.toLowerCase();
  const num = Number(val);

  if ((normalizedType === "bytes" || normalizedType === "formatted_bytes") && !isNaN(num)) {
    return bytesToString(num, unitSystem);
  }
  if (normalizedType === "duration" && !isNaN(num)) {
    return formatDuration(num);
  }
  if (normalizedType === "boolean") {
    return val === true || val === "true" || val === 1 || val === "1" ? "Yes" : "No";
  }
  if (normalizedType === "float" && !isNaN(num)) {
    return num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  if (normalizedType === "int" && !isNaN(num)) {
    return num.toLocaleString();
  }
  if (typeof val === "number") return val.toLocaleString();
  if (typeof val === "boolean") return val ? "Yes" : "No";
  return String(val);
}
