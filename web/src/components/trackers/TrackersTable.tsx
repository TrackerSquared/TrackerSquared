import type { TrackerWithStats, Tracker } from "../../types/tracker";
import { COLUMNS, type ColumnKey } from "./columns";
import { buildTrackerSortOption, parseTrackerSortOption, type TableSortField, type TableSortOption } from "./sort";
import type { TrackersView } from "./metricValues";
import { TrackersTableRow } from "./TrackersTableRow";
import { Button } from "../ui/Button";
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, SearchIcon } from "../ui/icons";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

// Rows to show before the first load; the real count isn't known yet.
const SKELETON_ROWS = 5;

interface TrackersTableProps {
  trackersWithStats: TrackerWithStats[];
  view: TrackersView;
  visibleColumns: Set<ColumnKey>;
  selectedIds: Set<number>;
  syncingIds: Set<number>;
  syncFeedbackMap: Map<number, string>;
  sortOption: TableSortOption;
  onSortChange: (sort: TableSortOption) => void;
  onToggleSelectAll: () => void;
  onToggleSelect: (id: number) => void;
  onSyncTracker: (id: number) => Promise<void>;
  onEditTracker: (tracker: Tracker) => void;
  onDeleteTracker: (tracker: Tracker) => void;
  // A tracker's Pathways page, or null when it isn't in the dataset.
  pathwayPathFor: (tracker: Tracker) => string | null;
  onResetFilters: () => void;
  onAddTracker: () => void;
  totalTrackersCount: number;
  // Nothing has loaded yet: the real header over placeholder rows.
  isLoading?: boolean;
}

export function TrackersTable({
  trackersWithStats,
  view,
  visibleColumns,
  selectedIds,
  syncingIds,
  syncFeedbackMap,
  sortOption,
  onSortChange,
  onToggleSelectAll,
  onToggleSelect,
  onSyncTracker,
  onEditTracker,
  onDeleteTracker,
  pathwayPathFor,
  onResetFilters,
  onAddTracker,
  totalTrackersCount,
  isLoading = false,
}: TrackersTableProps) {
  const isAllSelected =
    trackersWithStats.length > 0 &&
    trackersWithStats.every(({ tracker }) => selectedIds.has(tracker.id));
  const isIndeterminate = selectedIds.size > 0 && !isAllSelected;

  const sort = parseTrackerSortOption(sortOption);

  // Clicking the sorted column flips it; another column starts high to low,
  // or A to Z for names.
  const handleSortClick = (field: TableSortField) => {
    if (sort.field === field) {
      onSortChange(buildTrackerSortOption(field, sort.direction === "asc" ? "desc" : "asc"));
    } else {
      onSortChange(buildTrackerSortOption(field, field === "name" ? "asc" : "desc"));
    }
  };

  // The sorted column shows its direction; the others hint on hover.
  const sortIcon = (field: TableSortField) => {
    const className = "w-3 h-3 shrink-0";
    if (sort.field !== field) {
      return <ChevronDownIcon className={`${className} opacity-0 group-hover/sort:opacity-100 transition-opacity`} strokeWidth={2.5} />;
    }
    const Icon = sort.direction === "asc" ? ChevronUpIcon : ChevronDownIcon;
    return <Icon className={`${className} text-blue-600 dark:text-blue-400`} strokeWidth={2.5} />;
  };

  const ariaSort = (field: TableSortField) =>
    sort.field !== field ? undefined : sort.direction === "asc" ? "ascending" : "descending";

  const sortButton = (field: TableSortField, label: string) => (
    <button
      type="button"
      onClick={() => handleSortClick(field)}
      className={`group/sort inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer hover:text-slate-700 dark:hover:text-slate-200 transition-colors ${
        sort.field === field ? "text-slate-700 dark:text-slate-200" : ""
      }`}
    >
      <span>{label}</span>
      {sortIcon(field)}
    </button>
  );

  if (totalTrackersCount === 0 && !isLoading) {
    return (
      <Card className="p-12 text-center">
        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 14.25h13.5m-13.5 0a3 3 0 0 1-3-3m3 3a3 3 0 1 0 0 6h13.5a3 3 0 1 0 0-6m-16.5-3a3 3 0 0 1 3-3h13.5a3 3 0 0 1 3 3m-19.5 0a4.5 4.5 0 0 1 .9-2.7L5.737 5.1a3.375 3.375 0 0 1 2.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 0 1 .9 2.7m0 0a3 3 0 0 1-3 3m0 3h.008v.008h-.008v-.008Zm0-6h.008v.008h-.008v-.008Zm-3 6h.008v.008h-.008v-.008Zm0-6h.008v.008h-.008v-.008Z" />
          </svg>
        </div>
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          No trackers configured yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          Add a tracker to start following its ratio, buffer and sync health.
        </p>
        <Button variant="primary" icon={<PlusIcon />} onClick={onAddTracker} className="mt-4">
          Add First Tracker
        </Button>
      </Card>
    );
  }

  if (trackersWithStats.length === 0 && !isLoading) {
    return (
      <Card className="p-12 text-center">
        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <SearchIcon className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
          No matching trackers found
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Try changing your search terms or resetting filters.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-3 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
        >
          Reset Filters
        </button>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider select-none">
              {/* Checkbox */}
              <th scope="col" className="py-3 pl-4 pr-2 w-10 min-w-[40px] whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = isIndeterminate;
                  }}
                  onChange={onToggleSelectAll}
                  aria-label="Select all trackers"
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 dark:bg-slate-800 cursor-pointer"
                />
              </th>

              {/* Tracker Identity */}
              <th scope="col" aria-sort={ariaSort("name")} className="py-3 px-3 min-w-[200px] max-w-[300px] whitespace-nowrap">
                {sortButton("name", "Tracker")}
              </th>

              {COLUMNS.filter((col) => visibleColumns.has(col.key)).map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={col.key === "group" ? undefined : ariaSort(col.key)}
                  className={`py-3 px-3 ${col.headerClasses}`}
                >
                  {col.key === "group" ? col.label : sortButton(col.key, col.label)}
                </th>
              ))}

              {/* Actions */}
              <th scope="col" className="py-3 pl-3 pr-4 w-20 min-w-[80px] text-right whitespace-nowrap">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs">
            {isLoading && Array.from({ length: SKELETON_ROWS }, (_, i) => (
              // Same cells and padding as TrackersTableRow, so the rows don't jump.
              <tr key={i}>
                <td className="py-3.5 pl-4 pr-2 w-10 min-w-[40px]">
                  <Skeleton className="w-4 h-4" />
                </td>
                <td className="py-3.5 px-3 min-w-[200px] max-w-[300px]">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="w-8 h-8 rounded-lg" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </td>
                {COLUMNS.filter((col) => visibleColumns.has(col.key)).map((col) => (
                  <td key={col.key} className={`py-3.5 px-3 ${col.cellClasses}`}>
                    <Skeleton className={col.key === "group" ? "h-5 w-20 rounded-full" : "h-3.5 w-14"} />
                  </td>
                ))}
                <td className="py-3.5 pl-3 pr-4 w-20 min-w-[80px]">
                  <div className="flex items-center justify-end gap-1.5">
                    <Skeleton className="w-7 h-7 rounded-lg" />
                    <Skeleton className="w-7 h-7 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
            {trackersWithStats.map(({ tracker, stats, sources }) => (
              <TrackersTableRow
                key={tracker.id}
                tracker={tracker}
                stats={stats}
                sources={sources}
                visibleColumns={visibleColumns}
                view={view}
                isSelected={selectedIds.has(tracker.id)}
                isSyncing={syncingIds.has(tracker.id)}
                syncFeedback={syncFeedbackMap.get(tracker.id) ?? null}
                pathwayPath={pathwayPathFor(tracker)}
                onToggleSelect={() => onToggleSelect(tracker.id)}
                onSync={() => onSyncTracker(tracker.id)}
                onEditTracker={() => onEditTracker(tracker)}
                onDelete={() => onDeleteTracker(tracker)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
