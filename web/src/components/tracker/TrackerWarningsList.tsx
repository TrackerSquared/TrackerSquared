import { Link } from "react-router-dom";
import type { Tracker } from "../../types/tracker";
import { SOURCE_LABELS, type SourceProblem } from "../../utils/sources";
import { trackerPath } from "../../utils/trackers";
import { PROBLEM_ACCENT } from "../ui/chipStyles";

export interface TrackerWarningEntry {
  tracker: Tracker;
  // Worst first, from sourceProblems().
  problems: SourceProblem[];
}

interface TrackerWarningsListProps {
  entries: TrackerWarningEntry[];
  // Links each tracker to its source settings; off when already on that tracker's page.
  linkTrackers: boolean;
  // Called when a tracker link is followed, e.g. to close a popover.
  onNavigate?: () => void;
  // Shows each tracker's name above its problems.
  showNames: boolean;
  // "short" is "qui stale · 3 days"; "full" is "qui: no data for 3 days (expected every hour)".
  detail: "short" | "full";
}

// Each affected tracker and what's wrong with its sources, one row per
// tracker. Shared by the warnings popover and the dashboard's attention tile.
export function TrackerWarningsList({ entries, linkTrackers, onNavigate, showNames, detail }: TrackerWarningsListProps) {
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
      {entries.map(({ tracker, problems }) => {
        const details = (
          <span className="min-w-0 flex-1">
            {showNames && (
              <span className="block font-semibold text-slate-800 dark:text-slate-200 truncate">{tracker.name}</span>
            )}
            {problems.map((p) => (
              <span key={p.source} className="block text-slate-600 dark:text-slate-300" title={p.message}>
                {detail === "short" ? p.shortMessage : `${SOURCE_LABELS[p.source]}: ${p.message}`}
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
              <Link to={`${trackerPath(tracker)}?edit=sources`} onClick={onNavigate} className="min-w-0 flex-1 flex">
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
  );
}
