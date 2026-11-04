import { useState, useRef, useEffect } from "react";
import { CustomSelect } from "../common/CustomSelect";
import { COLUMNS, type ColumnKey } from "./columns";
import type { DataSource } from "../../types/tracker";
import { DATA_SOURCES, SOURCE_LABELS, TRACKER_HEALTH_VALUES, type TrackerHealth } from "../../utils/sources";

const HEALTH_LABELS: Record<TrackerHealth, string> = {
  stale: "Stale",
  error: "Error",
  none: "No Sources",
  new: "Waiting for Data",
  ok: "All OK",
};

export type StatusFilter = "all" | "active" | "paused";
export type ProwlarrFilter = "all" | "linked" | "unlinked";
// "none" finds trackers with no source enabled, e.g. right after the upgrade.
export type SourceFilter = "all" | DataSource | "none";
export type HealthFilter = "all" | TrackerHealth;
import {
  TRACKER_SORT_FIELDS,
  type TableSortOption,
  type TableSortField,
  type TableSortDirection,
  parseTrackerSortOption,
  buildTrackerSortOption,
  getTrackerSortFieldLabel,
  getTrackerSortDirectionTooltip,
} from "./sort";

export type { TableSortOption, TableSortField, TableSortDirection };

interface TrackersToolbarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (status: StatusFilter) => void;
  prowlarrFilter: ProwlarrFilter;
  onProwlarrFilterChange: (filter: ProwlarrFilter) => void;
  sourceFilter: SourceFilter;
  onSourceFilterChange: (filter: SourceFilter) => void;
  healthFilter: HealthFilter;
  onHealthFilterChange: (filter: HealthFilter) => void;
  sortOption: TableSortOption;
  onSortChange: (sort: TableSortOption) => void;
  visibleColumns: Set<ColumnKey>;
  onToggleColumn: (key: ColumnKey) => void;
  onResetColumns: () => void;
  totalFiltered: number;
  totalCount: number;
}

export function TrackersToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  prowlarrFilter,
  onProwlarrFilterChange,
  sourceFilter,
  onSourceFilterChange,
  healthFilter,
  onHealthFilterChange,
  sortOption,
  onSortChange,
  visibleColumns,
  onToggleColumn,
  onResetColumns,
  totalFiltered,
  totalCount,
}: TrackersToolbarProps) {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isColumnsOpen, setIsColumnsOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);

  const { field, direction } = parseTrackerSortOption(sortOption);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setIsFilterOpen(false);
      }
      if (columnsRef.current && !columnsRef.current.contains(e.target as Node)) {
        setIsColumnsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsFilterOpen(false);
        setIsColumnsOpen(false);
      }
    };
    if (isFilterOpen || isColumnsOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFilterOpen, isColumnsOpen]);

  const handleFieldSelect = (newField: TableSortField) => {
    let nextDirection = direction;
    if (newField === "name" && field !== "name") {
      nextDirection = "asc";
    } else if (field === "name" && newField !== "name") {
      nextDirection = "desc";
    }

    onSortChange(buildTrackerSortOption(newField, nextDirection));
  };

  const handleDirectionToggle = () => {
    const nextDirection: TableSortDirection = direction === "asc" ? "desc" : "asc";
    onSortChange(buildTrackerSortOption(field, nextDirection));
  };

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (prowlarrFilter !== "all" ? 1 : 0) +
    (sourceFilter !== "all" ? 1 : 0) +
    (healthFilter !== "all" ? 1 : 0);

  const isFiltering =
    searchQuery.trim().length > 0 || activeFilterCount > 0;

  return (
    <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
      {/* Search Input Box */}
      <div className="relative flex-1 min-w-[220px]">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
          <svg
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
            />
          </svg>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search trackers by name, abbreviation, or URL..."
          className="w-full pl-9.5 pr-9 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900 border border-slate-200/80 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />

        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            title="Clear search"
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
          >
            <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold">
              ✕
            </span>
          </button>
        )}
      </div>

      {/* Filter Menu, Sort & Column Controls */}
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {/* Unified Filter Menu Dropdown */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => setIsFilterOpen(!isFilterOpen)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer shadow-2xs ${
              activeFilterCount > 0
                ? "bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold"
                : isFilterOpen
                ? "bg-slate-900 dark:bg-slate-800 text-white border-slate-900 dark:border-slate-700"
                : "bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            }`}
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 3c2.755 0 5.455.232 8.083.678.53.09.917.556.917 1.096v1.044a2.25 2.25 0 01-.659 1.591l-5.432 5.432a2.25 2.25 0 00-.659 1.591v2.927a2.25 2.25 0 01-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 00-.659-1.591L3.659 7.41A2.25 2.25 0 013 5.818V4.774c0-.54.386-1.006.917-1.096A48.32 48.32 0 0112 3z"
              />
            </svg>
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
            <span className="text-[10px]">▾</span>
          </button>

          {isFilterOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-40 text-xs animate-in fade-in zoom-in-95 duration-100">
              <div className="px-3 pb-2 mb-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] uppercase tracking-wider">
                  Filter Trackers
                </span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onStatusFilterChange("all");
                      onProwlarrFilterChange("all");
                      onSourceFilterChange("all");
                      onHealthFilterChange("all");
                    }}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer font-medium"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Status Section */}
              <div className="px-2 pb-2">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block px-1 mb-1">
                  Tracker Status
                </span>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => onStatusFilterChange("all")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      statusFilter === "all"
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>All Statuses</span>
                    {statusFilter === "all" && <span className="text-blue-600 dark:text-blue-400">✓</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => onStatusFilterChange("active")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      statusFilter === "active"
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span>Active Only</span>
                    </span>
                    {statusFilter === "active" && <span className="text-emerald-600 dark:text-emerald-400">✓</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => onStatusFilterChange("paused")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      statusFilter === "paused"
                        ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                      <span>Paused Only</span>
                    </span>
                    {statusFilter === "paused" && <span className="text-slate-900 dark:text-slate-100">✓</span>}
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 my-1" />

              {/* Source Health Section: active trackers only */}
              <div className="px-2 py-1">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block px-1 mb-1">
                  Source Health
                </span>
                <div className="space-y-0.5">
                  {(["all", ...TRACKER_HEALTH_VALUES] as HealthFilter[]).map((option) => {
                    const isSelected = healthFilter === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => onHealthFilterChange(option)}
                        className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold"
                            : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <span>{option === "all" ? "Any Health" : HEALTH_LABELS[option]}</span>
                        {isSelected && <span className="text-blue-600 dark:text-blue-400">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 my-1" />

              {/* Data Source Section */}
              <div className="px-2 py-1">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block px-1 mb-1">
                  Data Source
                </span>
                <div className="space-y-0.5">
                  {(["all", ...DATA_SOURCES, "none"] as SourceFilter[]).map((option) => {
                    const isSelected = sourceFilter === option;
                    const isNone = option === "none";
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => onSourceFilterChange(option)}
                        className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? isNone
                              ? "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold"
                              : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold"
                            : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <span>
                          {option === "all" ? "Any Source" : isNone ? "No Sources" : SOURCE_LABELS[option]}
                        </span>
                        {isSelected && (
                          <span className={isNone ? "text-amber-600 dark:text-amber-400" : "text-blue-600 dark:text-blue-400"}>✓</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 my-1" />

              {/* Prowlarr Section */}
              <div className="px-2 pt-1">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block px-1 mb-1">
                  Prowlarr Integration
                </span>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => onProwlarrFilterChange("all")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      prowlarrFilter === "all"
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>All Trackers</span>
                    {prowlarrFilter === "all" && <span className="text-blue-600 dark:text-blue-400">✓</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => onProwlarrFilterChange("linked")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      prowlarrFilter === "linked"
                        ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                      <span>Linked to Prowlarr</span>
                    </span>
                    {prowlarrFilter === "linked" && <span className="text-indigo-600 dark:text-indigo-400">✓</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => onProwlarrFilterChange("unlinked")}
                    className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      prowlarrFilter === "unlinked"
                        ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>Not Linked</span>
                    {prowlarrFilter === "unlinked" && <span className="text-slate-900 dark:text-slate-100">✓</span>}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sort Controls: Custom Dropdown Menu + Direction Toggle Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0 hidden md:inline">
            Sort by:
          </span>

          <CustomSelect<TableSortField>
            id="trackers-sort-trigger"
            value={field}
            onChange={handleFieldSelect}
            options={TRACKER_SORT_FIELDS.map((item) => ({ value: item.field, label: item.label }))}
            aria-label={`Sort by: ${getTrackerSortFieldLabel(field)}`}
          />

          {/* Direction Toggle Button (Icon only) */}
          <button
            type="button"
            onClick={handleDirectionToggle}
            title={getTrackerSortDirectionTooltip(field, direction)}
            aria-label={`Sort direction: ${direction.toUpperCase()}. Click to switch to ${
              direction === "asc" ? "descending" : "ascending"
            }.`}
            className="flex items-center justify-center p-1.5 text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-xl transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 select-none shrink-0 shadow-2xs"
          >
            {direction === "asc" ? (
              <svg
                className="w-4 h-4 text-blue-600 dark:text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 4.5h14.25M3 9h9.75M3 13.5h5.25m5.25-.75L17.25 9m0 0L21 12.75M17.25 9v12"
                />
              </svg>
            ) : (
              <svg
                className="w-4 h-4 text-blue-600 dark:text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 4.5h14.25M3 9h9.75M3 13.5h9.75m4.5-4.5v12m0 0l-3.75-3.75M17.25 21L21 17.25"
                />
              </svg>
            )}
          </button>
        </div>

        {/* Columns Dropdown Toggle */}
        <div className="relative" ref={columnsRef}>
          <button
            type="button"
            onClick={() => setIsColumnsOpen(!isColumnsOpen)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer shadow-2xs ${
              isColumnsOpen
                ? "bg-slate-900 dark:bg-slate-800 text-white border-slate-900 dark:border-slate-700"
                : "bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            }`}
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v13.5c0 .621.504 1.125 1.125 1.125z"
              />
            </svg>
            <span>Columns ({visibleColumns.size})</span>
            <span className="text-[10px]">▾</span>
          </button>

          {isColumnsOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-52 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-40 text-xs animate-in fade-in zoom-in-95 duration-100">
              <div className="px-3 pb-2 mb-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] uppercase tracking-wider">
                  Toggle Fields
                </span>
                <button
                  type="button"
                  onClick={onResetColumns}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer font-medium"
                >
                  Reset
                </button>
              </div>

              <div className="max-h-60 overflow-y-auto px-1 py-0.5 space-y-0.5">
                {COLUMNS.map((col) => {
                  const isChecked = visibleColumns.has(col.key);
                  const label = col.label;
                  return (
                    <label
                      key={col.key}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-slate-700 dark:text-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleColumn(col.key)}
                        className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer"
                      />
                      <span className="font-medium">{label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Counter */}
        {isFiltering && (
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium pl-1">
            <strong className="text-slate-800 dark:text-slate-200">{totalFiltered}</strong> of {totalCount}
          </span>
        )}
      </div>
    </div>
  );
}
