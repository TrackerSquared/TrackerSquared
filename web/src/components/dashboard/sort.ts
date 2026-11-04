export type SortField =
  | "name"
  | "sync"
  | "buffer"
  | "ratio"
  | "seedsize";

export type SortDirection = "asc" | "desc";

export type SortOption = `${SortField}-${SortDirection}`;

export interface SortFieldOption {
  field: SortField;
  label: string;
  defaultDirection: SortDirection;
}

export const SORT_FIELDS: SortFieldOption[] = [
  { field: "name", label: "Name", defaultDirection: "asc" },
  { field: "sync", label: "Last Synced", defaultDirection: "desc" },
  { field: "buffer", label: "Buffer", defaultDirection: "desc" },
  { field: "ratio", label: "Ratio", defaultDirection: "desc" },
  { field: "seedsize", label: "Seed Size", defaultDirection: "desc" },
];

export const DASHBOARD_SORT_STORAGE_KEY = "tracker_squared_dashboard_sort";
export const DEFAULT_SORT_OPTION: SortOption = "sync-desc";

export const SORT_OPTIONS: { label: string; value: SortOption }[] = [
  { label: "Name: A to Z", value: "name-asc" },
  { label: "Name: Z to A", value: "name-desc" },
  { label: "Last Synced: Newest", value: "sync-desc" },
  { label: "Last Synced: Oldest", value: "sync-asc" },
  { label: "Buffer: High to Low", value: "buffer-desc" },
  { label: "Buffer: Low to High", value: "buffer-asc" },
  { label: "Ratio: High to Low", value: "ratio-desc" },
  { label: "Ratio: Low to High", value: "ratio-asc" },
  { label: "Seed Size: High to Low", value: "seedsize-desc" },
  { label: "Seed Size: Low to High", value: "seedsize-asc" },
];

export function isValidSortOption(value: unknown): value is SortOption {
  if (typeof value !== "string") return false;
  const parts = value.split("-");
  if (parts.length !== 2) return false;
  const [field, direction] = parts;
  return (
    SORT_FIELDS.some((f) => f.field === field) &&
    (direction === "asc" || direction === "desc")
  );
}

export function parseSortOption(option: SortOption): { field: SortField; direction: SortDirection } {
  if (!isValidSortOption(option)) {
    return { field: "sync", direction: "desc" };
  }
  const [field, direction] = option.split("-") as [SortField, SortDirection];
  return { field, direction };
}

export function buildSortOption(field: SortField, direction: SortDirection): SortOption {
  return `${field}-${direction}`;
}

export function getSortFieldLabel(field: SortField): string {
  const match = SORT_FIELDS.find((f) => f.field === field);
  return match ? match.label : field;
}

export function getSortDirectionLabel(field: SortField, direction: SortDirection): string {
  if (field === "name") {
    return direction === "asc" ? "A → Z" : "Z → A";
  }
  if (field === "sync") {
    return direction === "desc" ? "Newest" : "Oldest";
  }
  return direction === "desc" ? "High → Low" : "Low → High";
}

export function getSortDirectionTooltip(field: SortField, direction: SortDirection): string {
  const currentLabel = getSortDirectionLabel(field, direction);
  const nextDirection = direction === "asc" ? "desc" : "asc";
  const nextLabel = getSortDirectionLabel(field, nextDirection);
  return `Currently: ${currentLabel} (${direction.toUpperCase()}). Click to sort ${nextLabel} (${nextDirection.toUpperCase()}).`;
}

export function getInitialDashboardSort(urlParam?: string | null): SortOption {
  if (urlParam && isValidSortOption(urlParam)) {
    return urlParam;
  }
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(DASHBOARD_SORT_STORAGE_KEY);
      if (saved && isValidSortOption(saved)) {
        return saved;
      }
    }
  } catch {
    // Ignore localStorage access errors
  }
  return DEFAULT_SORT_OPTION;
}

export function saveDashboardSort(option: SortOption): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(DASHBOARD_SORT_STORAGE_KEY, option);
    }
  } catch (err) {
    console.error("Failed to save dashboard sort preference", err);
  }
}
