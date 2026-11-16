import type { Tracker, TrackerDataPoint } from "../../types/tracker";
import { bytesToString, formatDate } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { Button } from "../ui/Button";
import { WarningIcon } from "../ui/icons";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-surface rounded-2xl border border-line shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-datapoint-title"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 text-danger-fg">
            <div className="w-10 h-10 rounded-xl bg-danger-soft flex items-center justify-center shrink-0 border border-danger-line">
              <WarningIcon className="w-5 h-5 text-danger-fg" />
            </div>
            <div>
              <h3
                id="delete-datapoint-title"
                className="text-base font-bold text-fg tracking-tight"
              >
                Delete Datapoint?
              </h3>
              <p className="text-xs text-fg-muted mt-0.5">
                This record will be permanently deleted.
              </p>
            </div>
          </div>

          <div className="p-3 bg-well border border-line-strong rounded-xl text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-fg-muted font-medium">Tracker:</span>
              <span className="text-fg font-bold">{trackerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-muted font-medium">Timestamp:</span>
              <span className="text-fg font-medium">
                {formatDate(datapoint.timestamp, true)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-muted font-medium">Upload:</span>
              <span className="text-success-strong font-semibold">
                {datapoint.upload != null ? bytesToString(datapoint.upload, settings.unitSystem) : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-muted font-medium">Download:</span>
              <span className="tone-download text-tone-fg font-semibold">
                {datapoint.download != null ? bytesToString(datapoint.download, settings.unitSystem) : "—"}
              </span>
            </div>
          </div>

          <p className="text-xs text-fg-muted">
            Deleting this snapshot may affect time-range delta calculations and graph curves for this tracker.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button onClick={onCancel} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={onConfirm} busy={isDeleting}>
              Delete Datapoint
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
