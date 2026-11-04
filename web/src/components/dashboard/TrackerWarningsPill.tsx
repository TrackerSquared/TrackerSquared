import { Link } from "react-router-dom";
import type { TrackerWithStats } from "../../types/tracker";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { sourceProblems } from "../../utils/sources";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { TrackerWarningsPanel, WARNINGS_PANEL_WIDTH } from "../tracker/TrackerWarningsPanel";

interface TrackerWarningsPillProps {
  trackersWithStats: TrackerWithStats[];
}

// The number of trackers with stale or failing sources, in a filled circle
// beside the page heading. Clicking it lists them. Hidden when all are healthy.
export function TrackerWarningsPill({ trackersWithStats }: TrackerWarningsPillProps) {
  const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(WARNINGS_PANEL_WIDTH, "left");

  // Trackers with failing sources first, then stale.
  const entries = trackersWithStats
    .map(({ tracker, sources }) => ({ tracker, problems: sourceProblems(tracker.is_active, sources) }))
    .filter((e) => e.problems.length > 0)
    .sort((a, b) => Number(b.problems[0].status === "error") - Number(a.problems[0].status === "error"));
  if (entries.length === 0) return null;

  const worst = entries[0].problems[0].status;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`${entries.length} tracker${entries.length === 1 ? "" : "s"} need attention`}
        title="Trackers needing attention: click for details"
        className={`inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full text-xs font-bold text-white dark:text-slate-950 hover:opacity-90 transition-opacity cursor-pointer ${PROBLEM_ACCENT[worst].fill}`}
      >
        {entries.length}
      </button>

      {position && (
        <TrackerWarningsPanel
          entries={entries}
          position={position}
          panelRef={panelRef}
          linkTrackers
          onClose={close}
          footer={
            <Link
              to="/trackers?sort=health-desc"
              onClick={close}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              View in Trackers →
            </Link>
          }
        />
      )}
    </>
  );
}
