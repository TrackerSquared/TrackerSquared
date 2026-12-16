import type { Definition } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { bytesToString, formatDuration } from "./format.ts";

// The type of each custom metric a definition declares, plus any a step reads
// without declaring, keyed by metric key.
export function customMetricTypes(definition?: Definition): Record<string, string> {
  const types: Record<string, string> = { ...(definition?.custom_metrics ?? {}) };
  for (const step of definition?.steps ?? []) {
    for (const field of step.response?.custom ?? []) {
      if (field.key && !types[field.key]) types[field.key] = field.type;
    }
  }
  return types;
}

// "titlesUploaded" or "titles_uploaded" -> "Titles Uploaded".
export function formatCustomMetricLabel(key: string): string {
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
