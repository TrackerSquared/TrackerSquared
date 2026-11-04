import { Fragment } from "react";
import type { TrackerWithStats, Tracker } from "../../types/tracker";
import type { TableSortOption } from "./TrackersToolbar";
import type { ColumnKey } from "./columns";
import { TrackersTableRow } from "./TrackersTableRow";
import { TrackersRowDrawer } from "./TrackersRowDrawer";

interface TrackersTableProps {
  trackersWithStats: TrackerWithStats[];
  visibleColumns: Set<ColumnKey>;
  selectedIds: Set<number>;
  expandedIds: Set<number>;
  syncingIds: Set<number>;
  syncFeedbackMap: Map<number, string>;
  sortOption: TableSortOption;
  onSortChange: (sort: TableSortOption) => void;
  onToggleSelectAll: () => void;
  onToggleSelect: (id: number) => void;
  onToggleExpand: (id: number) => void;
  onToggleActive: (id: number, active: boolean) => Promise<void>;
  onSyncTracker: (id: number) => Promise<void>;
  onEditTracker: (tracker: Tracker) => void;
  onEditCredentials: (tracker: Tracker) => void;
  onLinkProwlarr: (tracker: Tracker) => void;
  onDeleteTracker: (tracker: Tracker) => void;
  onToast: (toast: { type: "success" | "error"; title: string; message: string }) => void;
  onResetFilters: () => void;
  onAddTracker: () => void;
  totalTrackersCount: number;
}

export function TrackersTable({
  trackersWithStats,
  visibleColumns,
  selectedIds,
  expandedIds,
  syncingIds,
  syncFeedbackMap,
  sortOption,
  onSortChange,
  onToggleSelectAll,
  onToggleSelect,
  onToggleExpand,
  onToggleActive,
  onSyncTracker,
  onEditTracker,
  onEditCredentials,
  onLinkProwlarr,
  onDeleteTracker,
  onToast,
  onResetFilters,
  onAddTracker,
  totalTrackersCount,
}: TrackersTableProps) {
  const isAllSelected =
    trackersWithStats.length > 0 &&
    trackersWithStats.every(({ tracker }) => selectedIds.has(tracker.id));
  const isIndeterminate = selectedIds.size > 0 && !isAllSelected;

  const handleSortClick = (field: string) => {
    switch (field) {
      case "name":
        onSortChange(sortOption === "name-asc" ? "name-desc" : "name-asc");
        break;
      case "ratio":
        onSortChange(sortOption === "ratio-desc" ? "ratio-asc" : "ratio-desc");
        break;
      case "buffer":
        onSortChange(sortOption === "buffer-desc" ? "buffer-asc" : "buffer-desc");
        break;
      case "upload":
        onSortChange(sortOption === "upload-desc" ? "upload-asc" : "upload-desc");
        break;
      case "download":
        onSortChange(sortOption === "download-desc" ? "download-asc" : "download-desc");
        break;
      case "seeding":
        onSortChange(sortOption === "seeding-desc" ? "seeding-asc" : "seeding-desc");
        break;
      case "seedsize":
        onSortChange(sortOption === "seedsize-desc" ? "seedsize-asc" : "seedsize-desc");
        break;
      case "bonus":
        onSortChange(sortOption === "bonus-desc" ? "bonus-asc" : "bonus-desc");
        break;
      case "sync":
        onSortChange(sortOption === "sync-desc" ? "sync-asc" : "sync-desc");
        break;
    }
  };

  const getSortIcon = (activeOption: TableSortOption, secondaryOption?: TableSortOption) => {
    if (sortOption === activeOption) {
      return <span className="text-blue-600 font-bold ml-1">▲</span>;
    }
    if (secondaryOption && sortOption === secondaryOption) {
      return <span className="text-blue-600 font-bold ml-1">▼</span>;
    }
    return <span className="text-slate-300 ml-1">▲</span>;
  };

  const totalVisibleCols = 3 + visibleColumns.size; // Checkbox/Expand + Tracker + columns + Actions

  if (totalTrackersCount === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg font-bold">
          ⌗
        </div>
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          No trackers configured yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          Add your private trackers to track ratios, sync stats, and link Prowlarr indexers.
        </p>
        <button
          type="button"
          onClick={onAddTracker}
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
        >
          <span>+ Add First Tracker</span>
        </button>
      </div>
    );
  }

  if (trackersWithStats.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3 text-sm font-bold">
          🔍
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
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider select-none">
              {/* Checkbox & Expand */}
              <th scope="col" className="py-3 pl-4 pr-2 w-14 min-w-[56px] whitespace-nowrap">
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
              <th scope="col" className="py-3 px-3 min-w-[200px] max-w-[300px] whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSortClick("name")}
                  className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                >
                  <span>Tracker</span>
                  {getSortIcon("name-asc", "name-desc")}
                </button>
              </th>

              {/* Status */}
              {visibleColumns.has("status") && (
                <th scope="col" className="py-3 px-3 w-28 min-w-[112px] whitespace-nowrap">
                  Status
                </th>
              )}

              {/* User Group */}
              {visibleColumns.has("group") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  User Group
                </th>
              )}

              {/* Ratio */}
              {visibleColumns.has("ratio") && (
                <th scope="col" className="py-3 px-3 w-24 min-w-[96px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("ratio")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Ratio</span>
                    {getSortIcon("ratio-asc", "ratio-desc")}
                  </button>
                </th>
              )}

              {/* Buffer */}
              {visibleColumns.has("buffer") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("buffer")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Buffer</span>
                    {getSortIcon("buffer-asc", "buffer-desc")}
                  </button>
                </th>
              )}

              {/* Seed Size (Split) */}
              {visibleColumns.has("seedsize") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("seedsize")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Seed Size</span>
                    {getSortIcon("seedsize-asc", "seedsize-desc")}
                  </button>
                </th>
              )}

              {/* Upload (Split) */}
              {visibleColumns.has("upload") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("upload")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Upload</span>
                    {getSortIcon("upload-asc", "upload-desc")}
                  </button>
                </th>
              )}

              {/* Download (Split) */}
              {visibleColumns.has("download") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("download")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Download</span>
                    {getSortIcon("download-asc", "download-desc")}
                  </button>
                </th>
              )}

              {/* Seeding (Split) */}
              {visibleColumns.has("seeding") && (
                <th scope="col" className="py-3 px-3 w-28 min-w-[112px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("seeding")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Seeding</span>
                    {getSortIcon("seeding-asc", "seeding-desc")}
                  </button>
                </th>
              )}

              {/* Bonus Points (Split) */}
              {visibleColumns.has("bonus") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("bonus")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Bonus Pts</span>
                    {getSortIcon("bonus-asc", "bonus-desc")}
                  </button>
                </th>
              )}

              {/* Tokens (Split) */}
              {visibleColumns.has("tokens") && (
                <th scope="col" className="py-3 px-3 w-24 min-w-[96px] whitespace-nowrap">
                  Tokens
                </th>
              )}

              {/* Last Sync */}
              {visibleColumns.has("sync") && (
                <th scope="col" className="py-3 px-3 w-32 min-w-[128px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("sync")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Last Sync</span>
                    {getSortIcon("sync-asc", "sync-desc")}
                  </button>
                </th>
              )}

              {/* Uploads */}
              {visibleColumns.has("uploads") && (
                <th scope="col" className="py-3 px-3 w-28 min-w-[112px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("uploads")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Uploads</span>
                    {getSortIcon("uploads-desc" as TableSortOption)}
                  </button>
                </th>
              )}

              {/* Snatched */}
              {visibleColumns.has("snatched") && (
                <th scope="col" className="py-3 px-3 w-28 min-w-[112px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("snatched")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Snatched</span>
                    {getSortIcon("snatched-desc" as TableSortOption)}
                  </button>
                </th>
              )}

              {/* Required Ratio */}
              {visibleColumns.has("required_ratio") && (
                <th scope="col" className="py-3 px-3 w-28 min-w-[112px] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSortClick("required_ratio")}
                    className="flex items-center hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer font-bold"
                  >
                    <span>Required Ratio</span>
                    {getSortIcon("required_ratio-desc" as TableSortOption)}
                  </button>
                </th>
              )}

              {/* Actions */}
              <th scope="col" className="py-3 pl-3 pr-4 w-20 min-w-[80px] text-right whitespace-nowrap">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs">
            {trackersWithStats.map(({ tracker, stats, sources }) => {
              const isSelected = selectedIds.has(tracker.id);
              const isExpanded = expandedIds.has(tracker.id);
              const isSyncing = syncingIds.has(tracker.id);
              const syncFeedback = syncFeedbackMap.get(tracker.id) || null;

              return (
                <Fragment key={tracker.id}>
                  <TrackersTableRow
                    tracker={tracker}
                    stats={stats}
                    sources={sources}
                    visibleColumns={visibleColumns}
                    isSelected={isSelected}
                    isExpanded={isExpanded}
                    isSyncing={isSyncing}
                    syncFeedback={syncFeedback}
                    onToggleSelect={() => onToggleSelect(tracker.id)}
                    onToggleExpand={() => onToggleExpand(tracker.id)}
                    onToggleActive={(active) => onToggleActive(tracker.id, active)}
                    onSync={() => onSyncTracker(tracker.id)}
                    onEditTracker={() => onEditTracker(tracker)}
                    onEditCredentials={() => onEditCredentials(tracker)}
                    onLinkProwlarr={() => onLinkProwlarr(tracker)}
                    onDelete={() => onDeleteTracker(tracker)}
                  />

                  {isExpanded && (
                    <tr className="bg-slate-50/50 dark:bg-slate-950/40">
                      <td colSpan={totalVisibleCols} className="p-0 border-b border-slate-200 dark:border-slate-800">
                        <div className="w-full min-w-0">
                          <TrackersRowDrawer
                            tracker={tracker}
                            sources={sources}
                            onOpenLinkModal={() => onLinkProwlarr(tracker)}
                            onEditTracker={() => onEditTracker(tracker)}
                            onEditCredentials={() => onEditCredentials(tracker)}
                            onToast={onToast}
                            onCollapse={() => onToggleExpand(tracker.id)}
                          />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
