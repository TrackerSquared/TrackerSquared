import { Fragment, type ReactNode } from "react";
import { motion, AnimatePresence, LayoutGroup } from "motion/react";
import type { Tracker, TrackerDataPoint } from "../../types/tracker";
import type { UpdateDataPointInput } from "../../types/datapoints";
import { DatapointsTableRow } from "./DatapointsTableRow";
import { DatapointRowDrawer } from "./DatapointRowDrawer";
import { datapointKey } from "../../utils/sources";
import { SelectCheckbox } from "../common/SelectCheckbox";

interface DatapointsTableProps {
  datapoints: TrackerDataPoint[];
  trackerMap: Map<number, Tracker>;
  expandedKey: string | null;
  focusedKey?: string | null;
  isLoading: boolean;
  // How many placeholder rows to show while the first page loads.
  skeletonRows: number;
  selected: ReadonlyMap<string, unknown>;
  // Rows a bulk action is running on, and rows fading out after one.
  pendingKeys: ReadonlySet<string>;
  leavingKeys: ReadonlySet<string>;
  failedKey: string | null;
  // Animates rows sliding into the gaps left by removed ones.
  slide: boolean;
  onToggleExpand: (datapoint: TrackerDataPoint) => void;
  onToggleSelect: (datapoint: TrackerDataPoint, shiftKey: boolean) => void;
  onSelectPage: (selected: boolean) => void;
  onSaveDatapoint: (
    datapoint: TrackerDataPoint,
    updated: UpdateDataPointInput
  ) => Promise<void>;
  onDeleteDatapoint: (datapoint: TrackerDataPoint) => void;
  onResetFilter?: () => void;
}

export function DatapointsTable({
  datapoints,
  trackerMap,
  expandedKey,
  focusedKey,
  isLoading,
  skeletonRows,
  selected,
  pendingKeys,
  leavingKeys,
  failedKey,
  slide,
  onToggleExpand,
  onToggleSelect,
  onSelectPage,
  onSaveDatapoint,
  onDeleteDatapoint,
  onResetFilter,
}: DatapointsTableProps) {
  const totalCols = 5;
  const selectable = datapoints.filter((dp) => dp.source !== "aggregated");
  const selectedOnPage = selectable.filter((dp) => selected.has(datapointKey(dp))).length;
  const pageCheckbox = (
    <SelectCheckbox
      checked={selectable.length > 0 && selectedOnPage === selectable.length}
      indeterminate={selectedOnPage > 0}
      onToggle={() => onSelectPage(selectedOnPage < selectable.length)}
      label="Select all on this page"
      disabled={selectable.length === 0}
    />
  );

  // Loads inside the real table, with as many rows as the page will have, so
  // nothing moves when the data arrives.
  if (isLoading && datapoints.length === 0) {
    return (
      <TableFrame selectAll={<SelectCheckbox checked={false} onToggle={() => {}} label="Select all on this page" disabled />}>
        <tbody aria-busy className="divide-y divide-slate-100 dark:divide-slate-800/60 animate-pulse">
          {Array.from({ length: skeletonRows }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </tbody>
      </TableFrame>
    );
  }

  if (datapoints.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto mb-3 text-lg font-bold">
          📊
        </div>
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
          No datapoints found
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          No historical metrics recorded matching your filter criteria.
        </p>
        {onResetFilter && (
          <button
            type="button"
            onClick={onResetFilter}
            className="mt-3 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
          >
            Reset Filter
          </button>
        )}
      </div>
    );
  }

  return (
    <TableFrame selectAll={pageCheckbox}>
      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900">
        <LayoutGroup>
          {datapoints.map((dp) => {
            const tracker = trackerMap.get(dp.tracker_id);
            const key = datapointKey(dp);
            const isExpanded = expandedKey === key;
            const isFocused = focusedKey === key;

            return (
              <Fragment key={key}>
                <DatapointsTableRow
                  datapoint={dp}
                  tracker={tracker}
                  isExpanded={isExpanded}
                  isFocused={isFocused}
                  isSelected={selected.has(key)}
                  isPending={pendingKeys.has(key)}
                  isLeaving={leavingKeys.has(key)}
                  isFailed={failedKey === key}
                  slide={slide}
                  onToggleExpand={onToggleExpand}
                  onToggleSelect={onToggleSelect}
                  onDelete={onDeleteDatapoint}
                />

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.tr
                      key={`drawer-tr-${key}`}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15, layout: { duration: slide ? 0.2 : 0 } }}
                      className="bg-slate-50/50 dark:bg-slate-900/50"
                    >
                      <td colSpan={totalCols} className="p-0 border-b border-slate-200 dark:border-slate-800">
                        <motion.div
                          key={`drawer-content-${key}`}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.25, ease: [0.04, 0.62, 0.23, 0.98] }}
                          className="overflow-hidden w-full min-w-0 max-w-full"
                        >
                          <DatapointRowDrawer
                            datapoint={dp}
                            tracker={tracker}
                            onSave={(updated) =>
                              onSaveDatapoint(dp, updated)
                            }
                            onDelete={() => onDeleteDatapoint(dp)}
                            onCollapse={() => onToggleExpand(dp)}
                          />
                        </motion.div>
                      </td>
                    </motion.tr>
                  )}
                </AnimatePresence>
              </Fragment>
            );
          })}
        </LayoutGroup>
      </tbody>
    </TableFrame>
  );
}

function TableFrame({ selectAll, children }: { selectAll: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/60 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider select-none">
              <th scope="col" className="py-3 pl-4 pr-2 w-16">
                <div className="flex items-center">{selectAll}</div>
              </th>
              <th scope="col" className="py-3 px-3 min-w-[170px] max-w-[240px]">
                Tracker
              </th>
              <th scope="col" className="py-3 px-3 w-36 min-w-[125px]">
                Timestamp
              </th>
              <th scope="col" className="py-3 px-3 min-w-[280px]">
                Captured Metrics
              </th>
              <th scope="col" className="py-3 pl-3 pr-4 w-20 min-w-[70px] text-right">
                Actions
              </th>
            </tr>
          </thead>
          {children}
        </table>
      </div>
    </div>
  );
}

// Sized like DatapointsTableRow: the same cell padding, and two lines of text
// in the tracker and timestamp cells.
function SkeletonRow() {
  const bar = "rounded bg-slate-200 dark:bg-slate-700";
  return (
    <tr>
      <td className="py-3.5 pl-4 pr-2 w-16">
        <div className="flex items-center gap-2">
          <div className={`w-4 h-4 ${bar}`} />
          <div className={`w-5 h-5 ${bar}`} />
        </div>
      </td>
      <td className="py-3.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 shrink-0 rounded-md bg-slate-200 dark:bg-slate-700" />
          <div>
            <div className={`h-4 w-28 ${bar}`} />
            <div className={`h-3 w-16 mt-1 ${bar}`} />
          </div>
        </div>
      </td>
      <td className="py-3.5 px-3">
        <div className={`h-4 w-20 ${bar}`} />
        <div className={`h-3 w-14 mt-1 ${bar}`} />
      </td>
      <td className="py-3.5 px-3">
        <div className="flex gap-1.5">
          <div className={`h-5 w-20 ${bar}`} />
          <div className={`h-5 w-24 ${bar}`} />
          <div className={`h-5 w-16 ${bar}`} />
        </div>
      </td>
      <td className="py-3.5 pl-3 pr-4">
        <div className="flex justify-end gap-1">
          <div className={`w-6 h-6 ${bar}`} />
          <div className={`w-6 h-6 ${bar}`} />
        </div>
      </td>
    </tr>
  );
}
