import type { Tracker, TrackerDataPoint } from "../../types/tracker";
import { bytesToString, formatDate } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";

interface DeleteDatapointDialogProps {
  isOpen: boolean;
  datapoint: TrackerDataPoint | null;
  tracker?: Tracker;
  isDeleting: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export function DeleteDatapointDialog({
  isOpen,
  datapoint,
  tracker,
  isDeleting,
  onConfirm,
  onCancel,
}: DeleteDatapointDialogProps) {
  const { settings } = useSettings();

  if (!isOpen || !datapoint) return null;

  const trackerName = tracker?.name || `Tracker #${datapoint.tracker_id}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-datapoint-title"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 flex items-center justify-center shrink-0 border border-red-100 dark:border-red-900/50">
              <svg
                className="w-5 h-5 text-red-600 dark:text-red-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                />
              </svg>
            </div>
            <div>
              <h3
                id="delete-datapoint-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight"
              >
                Delete Datapoint?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                This record will be permanently deleted.
              </p>
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Tracker:</span>
              <span className="text-slate-900 dark:text-slate-100 font-bold">{trackerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Timestamp:</span>
              <span className="text-slate-900 dark:text-slate-100 font-medium">
                {formatDate(datapoint.timestamp, true)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Upload:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {datapoint.upload != null ? bytesToString(datapoint.upload, settings.unitSystem) : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Download:</span>
              <span className="text-indigo-700 dark:text-indigo-400 font-semibold">
                {datapoint.download != null ? bytesToString(datapoint.download, settings.unitSystem) : "—"}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deleting this snapshot may affect time-range delta calculations and graph curves for this tracker.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isDeleting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isDeleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <svg
                    className="w-3.5 h-3.5 animate-spin text-white"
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
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete Datapoint</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
