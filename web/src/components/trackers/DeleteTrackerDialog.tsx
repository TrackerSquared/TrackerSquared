import { Button } from "../ui/Button";

interface DeleteTrackerDialogProps {
  isOpen: boolean;
  trackerNames: string[];
  isDeleting: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export function DeleteTrackerDialog({
  isOpen,
  trackerNames,
  isDeleting,
  onConfirm,
  onCancel,
}: DeleteTrackerDialogProps) {
  if (!isOpen || trackerNames.length === 0) return null;

  const isMultiple = trackerNames.length > 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-tracker-title"
      >
        <div className="p-6">
          <div className="flex items-center gap-3 text-red-600 dark:text-red-400 mb-3">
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
                id="delete-tracker-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight"
              >
                {isMultiple
                  ? `Delete ${trackerNames.length} Trackers?`
                  : `Delete ${trackerNames[0]}?`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                This action cannot be undone.
              </p>
            </div>
          </div>

          <div className="mt-3 p-3 bg-red-50/70 dark:bg-red-950/30 border border-red-100 dark:border-red-900/40 rounded-xl text-xs text-red-800 dark:text-red-300 space-y-1">
            <p className="font-semibold">You will permanently remove:</p>
            <ul className="list-disc list-inside space-y-0.5 text-[11px] text-red-700 dark:text-red-400">
              <li>Stored credentials and API tokens</li>
              <li>Historical ratio, buffer, and traffic stats</li>
              <li>Prowlarr indexer link bindings</li>
            </ul>
          </div>

          {isMultiple && (
            <div className="mt-3 max-h-28 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-2 space-y-1">
              {trackerNames.map((name, i) => (
                <div key={i} className="text-xs text-slate-700 dark:text-slate-300 font-medium truncate">
                  • {name}
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button onClick={onCancel} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={onConfirm} busy={isDeleting}>
              Delete {isMultiple ? "Trackers" : "Tracker"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
