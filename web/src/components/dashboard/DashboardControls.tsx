import { CustomSelect } from "../common/CustomSelect";
import {
  SORT_FIELDS,
  type SortOption,
  type SortField,
  type SortDirection,
  parseSortOption,
  buildSortOption,
  getSortFieldLabel,
  getSortDirectionTooltip,
} from "./sort";

export type { SortOption, SortField, SortDirection };

export interface DashboardControlsProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  sortOption: SortOption;
  onSortChange: (option: SortOption) => void;
  totalResults: number;
  totalTrackers: number;
  viewMode?: "grid" | "list";
  onViewModeChange?: (mode: "grid" | "list") => void;
}

export function DashboardControls({
  searchQuery,
  onSearchChange,
  sortOption,
  onSortChange,
  totalResults,
  totalTrackers,
  viewMode = "grid",
  onViewModeChange,
}: DashboardControlsProps) {
  const isFiltering = searchQuery.trim().length > 0;
  const { field, direction } = parseSortOption(sortOption);

  const handleFieldSelect = (newField: SortField) => {
    // Default to natural direction when switching between name (alphabetical) and metrics (numeric/date)
    let nextDirection = direction;
    if (newField === "name" && field !== "name") {
      nextDirection = "asc";
    } else if (field === "name" && newField !== "name") {
      nextDirection = "desc";
    }

    onSortChange(buildSortOption(newField, nextDirection));
  };

  const handleDirectionToggle = () => {
    const nextDirection: SortDirection = direction === "asc" ? "desc" : "asc";
    onSortChange(buildSortOption(field, nextDirection));
  };

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs transition-colors">
      {/* Search Input Box */}
      <div className="relative flex-1">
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
          placeholder="Search trackers by name or URL..."
          className="w-full pl-9.5 pr-9 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100/80 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 border border-slate-200/80 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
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

      {/* View Mode, Sorting Control & Result Counter */}
      <div className="flex items-center gap-3 justify-between sm:justify-end shrink-0">
        {isFiltering && (
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Showing <strong className="text-slate-800 dark:text-slate-200">{totalResults}</strong>{" "}
            of {totalTrackers}
          </span>
        )}

        {/* View Mode Toggle (Grid vs List) */}
        {onViewModeChange && (
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => onViewModeChange("grid")}
              title="Grid View"
              aria-label="Grid View"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === "grid"
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs font-semibold"
                  : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("list")}
              title="Compact List View"
              aria-label="Compact List View"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs font-semibold"
                  : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              </svg>
            </button>
          </div>
        )}

        {/* Sort Controls: Custom Dropdown Menu + Direction Toggle Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0 hidden md:inline">
            Sort by:
          </span>

          <CustomSelect<SortField>
            id="dashboard-sort-trigger"
            value={field}
            onChange={handleFieldSelect}
            options={SORT_FIELDS.map((item) => ({ value: item.field, label: item.label }))}
            aria-label={`Sort by: ${getSortFieldLabel(field)}`}
            size="toolbar"
          />

          {/* Direction Toggle Button (Icon only) */}
          <button
            type="button"
            onClick={handleDirectionToggle}
            title={getSortDirectionTooltip(field, direction)}
            aria-label={`Sort direction: ${direction.toUpperCase()}. Click to switch to ${
              direction === "asc" ? "descending" : "ascending"
            }.`}
            className="flex items-center justify-center p-2 text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-xl transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 select-none shrink-0"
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
      </div>
    </div>
  );
}
