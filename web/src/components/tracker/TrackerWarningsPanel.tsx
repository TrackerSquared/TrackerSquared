import type { ReactNode, RefObject } from "react";
import { trackerPath } from "../../utils/trackers";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Tracker } from "../../types/tracker";
import { SOURCE_LABELS, type SourceProblem } from "../../utils/sources";
import { PROBLEM_ACCENT } from "../ui/chipStyles";

export const WARNINGS_PANEL_WIDTH = 320;

export interface TrackerWarningEntry {
  tracker: Tracker;
  // Worst first, from sourceProblems().
  problems: SourceProblem[];
}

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
      className="fixed z-50 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden text-xs"
    >
      <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-200 truncate">
        {title}
      </div>
      <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {entries.map(({ tracker, problems }) => {
          const details = (
            <span className="min-w-0 flex-1">
              {entries.length > 1 && (
                <span className="block font-semibold text-slate-800 dark:text-slate-200 truncate">{tracker.name}</span>
              )}
              {problems.map((p) => (
                <span key={p.source} className="block text-slate-600 dark:text-slate-300" title={p.message}>
                  {entries.length > 1 ? p.shortMessage : `${SOURCE_LABELS[p.source]}: ${p.message}`}
                </span>
              ))}
            </span>
          );
          // The userscript only sends data while you browse the tracker, so a
          // stale one is usually fixed by visiting the site.
          const showVisitSite =
            Boolean(tracker.url) && problems.some((p) => p.source === "userscript" && p.status === "stale");
          return (
            <li
              key={tracker.id}
              className={`flex items-start gap-2.5 px-3.5 py-2.5 ${
                linkTrackers ? "hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors" : ""
              }`}
            >
              <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${PROBLEM_ACCENT[problems[0].status].fill}`} />
              {linkTrackers ? (
                <Link to={`${trackerPath(tracker)}?edit=sources`} onClick={onClose} className="min-w-0 flex-1 flex">
                  {details}
                </Link>
              ) : (
                details
              )}
              {showVisitSite && (
                <a
                  href={tracker.url}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open ${tracker.name} so the userscript can send fresh stats`}
                  className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                >
                  Visit site <span aria-hidden>↗</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <div className="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex justify-end">
        {footer}
      </div>
    </div>,
    document.body
  );
}
