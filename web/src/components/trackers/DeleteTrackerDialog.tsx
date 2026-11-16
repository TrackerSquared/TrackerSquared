import { Button } from "../ui/Button";
import { WarningIcon } from "../ui/icons";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-surface rounded-2xl border border-line shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-tracker-title"
      >
        <div className="p-6">
          <div className="flex items-center gap-3 text-danger-fg mb-3">
            <div className="w-10 h-10 rounded-xl bg-danger-soft flex items-center justify-center shrink-0 border border-danger-line">
              <WarningIcon className="w-5 h-5 text-danger-fg" />
            </div>
            <div>
              <h3
                id="delete-tracker-title"
                className="text-base font-bold text-fg tracking-tight"
              >
                {isMultiple
                  ? `Delete ${trackerNames.length} Trackers?`
                  : `Delete ${trackerNames[0]}?`}
              </h3>
              <p className="text-xs text-fg-muted mt-0.5">
                This action cannot be undone.
              </p>
            </div>
          </div>

          <div className="mt-3 p-3 bg-danger-soft/70 border border-danger-line rounded-xl text-xs text-danger-strong space-y-1">
            <p className="font-semibold">You will permanently remove:</p>
            <ul className="list-disc list-inside space-y-0.5 text-[11px] text-danger-strong">
              <li>Stored credentials and API tokens</li>
              <li>Historical ratio, buffer, and traffic stats</li>
              <li>Prowlarr indexer link bindings</li>
            </ul>
          </div>

          {isMultiple && (
            <div className="mt-3 max-h-28 overflow-y-auto rounded-lg border border-line bg-well p-2 space-y-1">
              {trackerNames.map((name, i) => (
                <div key={i} className="text-xs text-fg-secondary font-medium truncate">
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
