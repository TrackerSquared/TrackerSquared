import type { DataSource, StandardMetricKey, Tracker } from "../../types/tracker";
import { DATA_SOURCES, SOURCE_LABELS } from "../../utils/sources";
import { TrackerSelect } from "../common/TrackerSelect";
import { CustomSelect } from "../common/CustomSelect";
import { FieldPresenceFilter } from "./FieldPresenceFilter";

interface DatapointsToolbarProps {
  trackers: Tracker[];
  selectedTrackerId: number;
  onTrackerChange: (trackerId: number) => void;
  selectedSource?: DataSource | "all";
  onSourceChange?: (source: DataSource | "all") => void;
  containsFields: StandardMetricKey[];
  missingFields: StandardMetricKey[];
  onFieldsChange: (contains: StandardMetricKey[], missing: StandardMetricKey[]) => void;
  onClearFilters: () => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  onRefresh: () => void;
  isLoading: boolean;
}

export function DatapointsToolbar({
  trackers,
  selectedTrackerId,
  onTrackerChange,
  selectedSource = "all",
  onSourceChange,
  containsFields,
  missingFields,
  onFieldsChange,
  onClearFilters,
  pageSize,
  onPageSizeChange,
  onRefresh,
  isLoading,
}: DatapointsToolbarProps) {
  const hasActiveFilters =
    selectedTrackerId !== 0 ||
    selectedSource !== "all" ||
    containsFields.length > 0 ||
    missingFields.length > 0;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      {/* Left: Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        {/* 1. Tracker Filter */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="tracker-filter"
            className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0"
          >
            Tracker:
          </label>
          <TrackerSelect
            id="tracker-filter"
            value={selectedTrackerId}
            onChange={(v) => onTrackerChange(parseInt(v, 10) || 0)}
            items={trackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
            allOption={{ value: 0, label: `All Trackers (${trackers.length})` }}
            highlighted={selectedTrackerId !== 0}
            className="min-w-48"
          />
        </div>

        {/* 2. Source Filter */}
        {onSourceChange && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="source-filter"
              className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0"
            >
              Source:
            </label>
            <CustomSelect
              id="source-filter"
              value={selectedSource}
              onChange={onSourceChange}
              options={[
                { value: "all", label: "All Sources" },
                ...DATA_SOURCES.map((source) => ({ value: source, label: SOURCE_LABELS[source] })),
              ]}
              highlighted={selectedSource !== "all"}
            />
          </div>
        )}

        {/* 3. Field Filter */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="field-filter"
            className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0"
          >
            Fields:
          </label>
          <FieldPresenceFilter
            id="field-filter"
            contains={containsFields}
            missing={missingFields}
            onChange={onFieldsChange}
          />
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Right: Page Size & Refresh Button */}
      <div className="flex items-center gap-3 self-end sm:self-auto">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Show:</span>
          <CustomSelect
            value={String(pageSize)}
            onChange={(v) => onPageSizeChange(parseInt(v, 10) || 25)}
            options={["25", "50", "100"].map((n) => ({ value: n, label: n }))}
            size="xs"
            aria-label="Rows per page"
          />
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title="Refresh datapoints"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-all disabled:opacity-50 cursor-pointer"
        >
          <svg
            className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-blue-600 dark:text-blue-400" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
            />
          </svg>
          <span>Refresh</span>
        </button>
      </div>
    </div>
  );
}
