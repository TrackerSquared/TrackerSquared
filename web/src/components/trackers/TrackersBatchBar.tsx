import { BatchBar, BatchBarButton } from "../common/BatchBar";
import { SyncIcon, TrashIcon } from "../ui/icons";

const POWER_ICON = (
  <svg className="w-3.5 h-3.5 text-fg-subtle" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M5.636 5.636a9 9 0 1 0 12.728 0M12 3v9" />
  </svg>
);

interface TrackersBatchBarProps {
  selectedCount: number;
  // Whether any selected tracker is enabled. If so the toggle disables them
  // all, to be safe; it only enables when every selected one is paused.
  anyActive: boolean;
  isSyncing: boolean;
  isUpdating: boolean;
  onSyncSelected: () => void;
  onSetActive: (active: boolean) => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
}

// The Trackers page's actions for selected rows: sync, enable or disable, and
// delete.
export function TrackersBatchBar({
  selectedCount,
  anyActive,
  isSyncing,
  isUpdating,
  onSyncSelected,
  onSetActive,
  onDeleteSelected,
  onClearSelection,
}: TrackersBatchBarProps) {
  const busy = isSyncing || isUpdating;
  return (
    <BatchBar count={selectedCount} onClear={onClearSelection}>
      <BatchBarButton
        label="Sync"
        icon={<SyncIcon className="w-3.5 h-3.5 text-fg-subtle" />}
        busy={isSyncing}
        disabled={isUpdating}
        title="Sync selected trackers"
        onClick={onSyncSelected}
      />
      <BatchBarButton
        label={anyActive ? "Disable" : "Enable"}
        icon={POWER_ICON}
        busy={isUpdating}
        disabled={isSyncing}
        title={anyActive ? "Pause syncing for the selected trackers" : "Resume syncing for the selected trackers"}
        onClick={() => onSetActive(!anyActive)}
      />
      <BatchBarButton
        label="Delete"
        icon={<TrashIcon className="w-3.5 h-3.5" />}
        tone="danger"
        disabled={busy}
        onClick={onDeleteSelected}
      />
    </BatchBar>
  );
}
