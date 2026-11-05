import { storageKey } from "../../utils/viewState";

export type ColumnKey =
  | "group"
  | "ratio"
  | "buffer"
  | "upload"
  | "download"
  | "seeding"
  | "seedsize"
  | "avg_seedtime"
  | "bonus"
  | "tokens"
  | "sync"
  | "uploads"
  | "snatched"
  | "required_ratio";

export interface ColumnDefinition {
  key: ColumnKey;
  label: string;
  defaultVisible: boolean;
  headerClasses: string;
  cellClasses: string;
}

export const COLUMNS: ColumnDefinition[] = [
  {
    key: "group",
    label: "User Group",
    defaultVisible: true,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "ratio",
    label: "Ratio",
    defaultVisible: true,
    headerClasses: "w-24 min-w-[96px] whitespace-nowrap",
    cellClasses: "w-24 min-w-[96px] whitespace-nowrap",
  },
  {
    key: "buffer",
    label: "Buffer",
    defaultVisible: true,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "seedsize",
    label: "Seed Size",
    defaultVisible: true,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "upload",
    label: "Upload",
    defaultVisible: false,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "download",
    label: "Download",
    defaultVisible: false,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "seeding",
    label: "Seeding",
    defaultVisible: false,
    headerClasses: "w-28 min-w-[112px] whitespace-nowrap",
    cellClasses: "w-28 min-w-[112px] whitespace-nowrap",
  },
  {
    key: "avg_seedtime",
    label: "Avg Seedtime",
    defaultVisible: false,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "bonus",
    label: "Bonus Points",
    defaultVisible: true,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "tokens",
    label: "Tokens",
    defaultVisible: false,
    headerClasses: "w-24 min-w-[96px] whitespace-nowrap",
    cellClasses: "w-24 min-w-[96px] whitespace-nowrap",
  },
  {
    key: "sync",
    label: "Last Sync",
    defaultVisible: true,
    headerClasses: "w-32 min-w-[128px] whitespace-nowrap",
    cellClasses: "w-32 min-w-[128px] whitespace-nowrap",
  },
  {
    key: "uploads",
    label: "Uploads",
    defaultVisible: false,
    headerClasses: "w-28 min-w-[112px] whitespace-nowrap",
    cellClasses: "w-28 min-w-[112px] whitespace-nowrap",
  },
  {
    key: "snatched",
    label: "Snatched",
    defaultVisible: false,
    headerClasses: "w-28 min-w-[112px] whitespace-nowrap",
    cellClasses: "w-28 min-w-[112px] whitespace-nowrap",
  },
  {
    key: "required_ratio",
    label: "Required Ratio",
    defaultVisible: false,
    headerClasses: "w-28 min-w-[112px] whitespace-nowrap",
    cellClasses: "w-28 min-w-[112px] whitespace-nowrap",
  },
];

function isColumnKey(value: unknown): value is ColumnKey {
  return COLUMNS.some((c) => c.key === value);
}

const STORAGE_KEY = storageKey("trackers", "columns");
const LEGACY_STORAGE_KEY = "tracker_squared_visible_columns_v3";

export function getInitialVisibleColumns(): Set<ColumnKey> {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Drops columns that no longer exist, e.g. the old Status column.
          const known = parsed.filter(isColumnKey);
          if (known.length > 0) return new Set(known);
        }
      }
      // Migrate v3 storage if present
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (Array.isArray(parsed)) {
          const migrated = new Set<ColumnKey>(parsed.filter(isColumnKey));
          if (migrated.has("upload")) {
            migrated.delete("upload");
            migrated.add("seedsize");
          }
          saveVisibleColumns(migrated);
          return migrated;
        }
      }
    }
  } catch {
    // fallback to defaults
  }
  return new Set(COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key));
}

export function saveVisibleColumns(visible: Set<ColumnKey>): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(visible)));
    }
  } catch (err) {
    console.error("Failed to save visible columns", err);
  }
}
