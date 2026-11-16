import type { ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { TrackerWarningsList, type TrackerWarningEntry } from "./TrackerWarningsList";

export const WARNINGS_PANEL_WIDTH = 320;

interface TrackerWarningsPanelProps {
  entries: TrackerWarningEntry[];
  position: { top: number; left: number };
  panelRef: RefObject<HTMLDivElement | null>;
  // Links each tracker to its source settings; off when already on that tracker's page.
  linkTrackers: boolean;
  onClose: () => void;
  footer: ReactNode;
}

// The panel opened from a warning icon or count: each affected tracker and
// what's wrong with its sources. Portalled to <body> so nothing clips it.
export function TrackerWarningsPanel({ entries, position, panelRef, linkTrackers, onClose, footer }: TrackerWarningsPanelProps) {
  const title =
    entries.length === 1
      ? `${entries[0].tracker.name} needs attention`
      : `${entries.length} trackers need attention`;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={title}
      // Stops clicks bubbling (through the portal) to clickable cards and rows.
      onClick={(e) => e.stopPropagation()}
      style={{ top: position.top, left: position.left, width: WARNINGS_PANEL_WIDTH }}
      className="fixed z-50 rounded-xl bg-surface border border-line shadow-xl overflow-hidden text-xs"
    >
      <div className="px-3.5 py-2.5 border-b border-line-subtle font-bold text-fg truncate">
        {title}
      </div>
      <div className="max-h-80 overflow-y-auto">
        <TrackerWarningsList
          entries={entries}
          linkTrackers={linkTrackers}
          onNavigate={onClose}
          showNames={entries.length > 1}
          detail={entries.length > 1 ? "short" : "full"}
        />
      </div>
      <div className="px-3.5 py-2 bg-well border-t border-line-subtle flex justify-end">
        {footer}
      </div>
    </div>,
    document.body
  );
}
