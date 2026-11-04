import { useState } from "react";
import type { StandardMetricKey, Tracker, TrackerDataPoint } from "../../types/tracker";
import type { BulkDataAction } from "../../types/datapoints";
import { BatchBar, BatchBarButton, BatchBarMenu } from "../common/BatchBar";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { METRIC_REGISTRY } from "../../utils/metricRegistry";
import { STANDARD_METRIC_KEYS } from "../../utils/metricKeys";
import { DATA_SOURCES, SOURCE_BADGE_CLASSES, SOURCE_LABELS } from "../../utils/sources";
import { countByTracker, isEditable, rowsEmptiedByClear, sourceClashes } from "../../utils/bulkDatapoints";

interface DatapointsBatchBarProps {
  selected: ReadonlyMap<string, TrackerDataPoint>;
  // Selected rows that aren't on the current page.
  notShownCount: number;
  // Offered when there are more matches than are selected.
  matchingCount: number | null;
  onSelectAllMatching?: () => void;
  isSelectingAll: boolean;
  trackerMap: Map<number, Tracker>;
  isRunning: boolean;
  onRun: (action: BulkDataAction) => Promise<boolean>;
  onClear: () => void;
}

const SOURCE_ICON = (
  <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
  </svg>
);

const ERASER_ICON = (
  <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9.75 14.25 12m0 0 2.25 2.25M14.25 12l2.25-2.25M14.25 12 12 14.25m-2.58 4.92-6.374-6.375a1.125 1.125 0 0 1 0-1.59L9.42 4.83c.21-.211.497-.33.795-.33H19.5a2.25 2.25 0 0 1 2.25 2.25v10.5a2.25 2.25 0 0 1-2.25 2.25h-9.284c-.298 0-.585-.119-.795-.33Z" />
  </svg>
);

const TRASH_ICON = (
  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
  </svg>
);

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

function listLabels(fields: StandardMetricKey[]): string {
  const labels = fields.map((f) => METRIC_REGISTRY[f].label);
  return labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

// The Datapoints page's actions for selected rows: move to another source,
// clear fields, or delete. Each asks for confirmation with a summary of what
// will happen, worked out from the selected rows.
export function DatapointsBatchBar({
  selected,
  notShownCount,
  matchingCount,
  onSelectAllMatching,
  isSelectingAll,
  trackerMap,
  isRunning,
  onRun,
  onClear,
}: DatapointsBatchBarProps) {
  // What the dialog describes. Kept after it closes, and the rows are a
  // snapshot, so its text doesn't change while it fades out.
  const [confirming, setConfirming] = useState<{ action: BulkDataAction; rows: TrackerDataPoint[] } | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [fieldsToClear, setFieldsToClear] = useState<StandardMetricKey[]>([]);

  const rows = [...selected.values()].filter(isEditable);
  const alreadyOn = (source: string) => rows.filter((r) => r.source === source).length;
  const showSelectAll = onSelectAllMatching && matchingCount !== null && matchingCount > selected.size;

  const note = (
    <>
      {notShownCount > 0 && <span>({notShownCount.toLocaleString()} not shown)</span>}
      {showSelectAll && (
        <button
          type="button"
          onClick={onSelectAllMatching}
          disabled={isSelectingAll}
          className="ml-2 font-semibold text-blue-300 hover:text-blue-200 underline-offset-2 hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {isSelectingAll ? "Selecting..." : `Select all ${matchingCount.toLocaleString()} matching`}
        </button>
      )}
    </>
  );

  const openConfirm = (action: BulkDataAction) => {
    setConfirming({ action, rows });
    setIsConfirmOpen(true);
  };

  const handleConfirm = async () => {
    if (!confirming) return;
    await onRun(confirming.action);
    setIsConfirmOpen(false);
  };

  return (
    <>
      <BatchBar count={selected.size} onClear={onClear} note={note}>
        <BatchBarMenu label="Change source" icon={SOURCE_ICON} width={200} heading="Move to source" disabled={isRunning}>
          {(close) =>
            DATA_SOURCES.map((source) => (
              <button
                key={source}
                type="button"
                onClick={() => {
                  close();
                  openConfirm({ action: "change_source", source });
                }}
                className="w-full px-3 py-1.5 text-xs text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${SOURCE_BADGE_CLASSES[source]}`}
                >
                  {SOURCE_LABELS[source]}
                </span>
                {alreadyOn(source) > 0 && (
                  <span
                    className="text-[10px] font-mono text-slate-400 dark:text-slate-500"
                    title="Selected datapoints already from this source"
                  >
                    {alreadyOn(source)}
                  </span>
                )}
              </button>
            ))
          }
        </BatchBarMenu>

        <BatchBarMenu label="Clear fields" icon={ERASER_ICON} width={240} heading="Fields to clear" disabled={isRunning}>
          {(close) => (
            <>
              {STANDARD_METRIC_KEYS.map((field) => {
                const withValue = rows.filter((r) => r[field] != null).length;
                return (
                  <label
                    key={field}
                    className="px-3 py-1 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={fieldsToClear.includes(field)}
                        onChange={(e) =>
                          setFieldsToClear((prev) =>
                            STANDARD_METRIC_KEYS.filter((f) => (f === field ? e.target.checked : prev.includes(f)))
                          )
                        }
                        className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer"
                      />
                      {METRIC_REGISTRY[field].label}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500" title="Selected rows with a value">
                      {withValue}
                    </span>
                  </label>
                );
              })}
              <div className="mt-1 px-3 pt-1.5 pb-1 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  disabled={fieldsToClear.length === 0}
                  onClick={() => {
                    close();
                    openConfirm({ action: "clear_fields", fields: fieldsToClear });
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {fieldsToClear.length > 0 ? `Clear ${plural(fieldsToClear.length, "field")}` : "Choose fields"}
                </button>
              </div>
            </>
          )}
        </BatchBarMenu>

        <BatchBarButton
          label="Delete"
          icon={TRASH_ICON}
          tone="danger"
          disabled={isRunning}
          onClick={() => openConfirm({ action: "delete" })}
        />
      </BatchBar>

      <BulkConfirmDialog
        isOpen={isConfirmOpen}
        action={confirming?.action ?? null}
        rows={confirming?.rows ?? []}
        trackerMap={trackerMap}
        busy={isRunning}
        onConfirm={handleConfirm}
        onCancel={() => setIsConfirmOpen(false)}
      />
    </>
  );
}

interface BulkConfirmDialogProps {
  isOpen: boolean;
  action: BulkDataAction | null;
  rows: TrackerDataPoint[];
  trackerMap: Map<number, Tracker>;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function BulkConfirmDialog({ isOpen, action, rows, trackerMap, busy, onConfirm, onCancel }: BulkConfirmDialogProps) {
  const count = plural(rows.length, "datapoint");
  const byTracker = [...countByTracker(rows)].sort((a, b) => b[1] - a[1]);
  const shownTrackers = byTracker.slice(0, 4);

  const breakdown = (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-xs space-y-1.5">
      {shownTrackers.map(([trackerId, n]) => (
        <div key={trackerId} className="flex justify-between">
          <span className="text-slate-500 dark:text-slate-400 font-medium">
            {trackerMap.get(trackerId)?.name ?? `Tracker #${trackerId}`}
          </span>
          <span className="text-slate-900 dark:text-slate-100 font-semibold tabular-nums">{n.toLocaleString()}</span>
        </div>
      ))}
      {byTracker.length > shownTrackers.length && (
        <div className="text-slate-400 dark:text-slate-500">and {plural(byTracker.length - shownTrackers.length, "more tracker")}</div>
      )}
    </div>
  );

  const note = (text: string, tone: "muted" | "warn" = "muted") => (
    <p className={`text-xs ${tone === "warn" ? "text-amber-700 dark:text-amber-400 font-medium" : "text-slate-500 dark:text-slate-400"}`}>
      {text}
    </p>
  );

  let title = "";
  let subtitle = "";
  let confirmLabel = "";
  let busyLabel = "";
  let tone: "default" | "danger" = "default";
  let blocked = false;
  let body = breakdown;

  if (action?.action === "delete") {
    title = `Delete ${count}?`;
    subtitle = "They will be permanently deleted.";
    confirmLabel = `Delete ${count}`;
    busyLabel = "Deleting...";
    tone = "danger";
    body = (
      <>
        {breakdown}
        {note("Deleting snapshots may change time-range deltas and graphs for these trackers.")}
      </>
    );
  } else if (action?.action === "clear_fields") {
    const emptied = rowsEmptiedByClear(rows, action.fields).length;
    title = `Clear ${listLabels(action.fields)}?`;
    subtitle = `On ${count}.`;
    confirmLabel = "Clear fields";
    busyLabel = "Clearing...";
    tone = emptied > 0 ? "danger" : "default";
    body = (
      <>
        {breakdown}
        {emptied > 0 &&
          note(
            `${plural(emptied, "datapoint")} will have no data left and will be deleted.`,
            "warn"
          )}
      </>
    );
  } else if (action?.action === "change_source") {
    const clashes = sourceClashes(rows);
    title = `Move ${count} to ${SOURCE_LABELS[action.source]}?`;
    subtitle = "Their values are kept; only the source changes.";
    confirmLabel = "Change source";
    busyLabel = "Moving...";
    blocked = clashes.length > 0;
    body = (
      <>
        {breakdown}
        {blocked
          ? note(
              `${plural(clashes.length, "group")} of selected datapoints share a tracker and time, so they can't all have the same source. Deselect all but one in each group.`,
              "warn"
            )
          : note("If another datapoint already has that source at the same time, nothing will be changed.")}
      </>
    );
  }

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={title}
      subtitle={subtitle}
      confirmLabel={confirmLabel}
      busyLabel={busyLabel}
      tone={tone}
      busy={busy}
      confirmDisabled={blocked}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {body}
    </ConfirmDialog>
  );
}
