import type { MetricColumn } from "./metricValues";

export type TableSortField = "name" | "sync" | "health" | MetricColumn;

export type TableSortDirection = "asc" | "desc";

export type TableSortOption = `${TableSortField}-${TableSortDirection}`;

export interface TableSortFieldOption {
  field: TableSortField;
  label: string;
}

// In the table's column order. Metric fields sort by what the column shows:
// the current value, or its change over the range.
export const TRACKER_SORT_FIELDS: TableSortFieldOption[] = [
  { field: "name", label: "Name" },
  { field: "ratio", label: "Ratio" },
  { field: "buffer", label: "Buffer" },
  { field: "seedsize", label: "Seed Size" },
  { field: "upload", label: "Upload" },
  { field: "download", label: "Download" },
  { field: "seeding", label: "Seeding" },
  { field: "avg_seedtime", label: "Avg Seedtime" },
  { field: "bonus", label: "Bonus Points" },
  { field: "tokens", label: "Tokens" },
  { field: "sync", label: "Last Sync" },
  { field: "uploads", label: "Uploads" },
  { field: "snatched", label: "Snatched" },
  { field: "required_ratio", label: "Required Ratio" },
  { field: "health", label: "Source Health" },
];

export function parseTrackerSortOption(option: TableSortOption): {
  field: TableSortField;
  direction: TableSortDirection;
} {
  const parts = option.split("-");
  const direction = (parts[parts.length - 1] === "asc" ? "asc" : "desc") as TableSortDirection;
  const field = parts.slice(0, -1).join("-") as TableSortField;
  return {
    field: field || "buffer",
    direction,
  };
}

export function buildTrackerSortOption(
  field: TableSortField,
  direction: TableSortDirection
): TableSortOption {
  return `${field}-${direction}` as TableSortOption;
}

export function getTrackerSortFieldLabel(field: TableSortField): string {
  return TRACKER_SORT_FIELDS.find((f) => f.field === field)?.label ?? field;
}

export function getTrackerSortDirectionTooltip(
  field: TableSortField,
  direction: TableSortDirection
): string {
  let currentLabel: string;
  let nextLabel: string;
  if (field === "name") {
    currentLabel = direction === "asc" ? "A → Z" : "Z → A";
    nextLabel = direction === "asc" ? "Z → A" : "A → Z";
  } else if (field === "health") {
    currentLabel = direction === "desc" ? "Worst first" : "Healthiest first";
    nextLabel = direction === "desc" ? "Healthiest first" : "Worst first";
  } else if (field === "sync") {
    currentLabel = direction === "desc" ? "Newest" : "Oldest";
    nextLabel = direction === "desc" ? "Oldest" : "Newest";
  } else {
    currentLabel = direction === "desc" ? "High to Low" : "Low to High";
    nextLabel = direction === "desc" ? "Low to High" : "High to Low";
  }
  const nextDirection = direction === "asc" ? "desc" : "asc";
  return `Currently: ${currentLabel} (${direction.toUpperCase()}). Click to switch to ${nextLabel} (${nextDirection.toUpperCase()}).`;
}
