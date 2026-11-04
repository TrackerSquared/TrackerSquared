import { Link } from "react-router-dom";
import { trackerPath } from "../../utils/trackers";
import type { Source, Tracker } from "../../types/tracker";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { sourceProblems } from "../../utils/sources";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { TrackerWarningsPanel, WARNINGS_PANEL_WIDTH } from "./TrackerWarningsPanel";

interface TrackerWarningButtonProps {
  tracker: Tracker;
  sources: Source[];
  // Opens source settings in place. Without it, "Manage sources" links to the tracker page.
  onManage?: () => void;
  size?: "sm" | "md" | "lg";
  align?: "left" | "right";
  className?: string;
}

const ICON_SIZES = { sm: "w-3.5 h-3.5", md: "w-4 h-4", lg: "w-5 h-5" };

// A warning triangle for a tracker with stale or failing sources. Clicking it
// opens the warnings panel for that tracker. Renders nothing when it's healthy.
export function TrackerWarningButton({ tracker, sources, onManage, size = "md", align = "left", className = "" }: TrackerWarningButtonProps) {
  const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(WARNINGS_PANEL_WIDTH, align);
  const problems = sourceProblems(tracker.is_active, sources);
  if (problems.length === 0) return null;

  const accent = PROBLEM_ACCENT[problems[0].status];
  const footerClass = "font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`${tracker.name}: ${problems.length} source${problems.length === 1 ? "" : "s"} need attention`}
        title="Source problems: click for details"
        className={`inline-flex items-center justify-center shrink-0 rounded-md p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${accent.icon} ${className}`}
      >
        <svg className={ICON_SIZES[size]} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {position && (
        <TrackerWarningsPanel
          entries={[{ tracker, problems }]}
          position={position}
          panelRef={panelRef}
          linkTrackers={false}
          onClose={close}
          footer={
            onManage ? (
              <button
                type="button"
                onClick={() => {
                  close();
                  onManage();
                }}
                className={footerClass}
              >
                Manage sources →
              </button>
            ) : (
              <Link to={`${trackerPath(tracker)}?edit=sources`} onClick={close} className={footerClass}>
                Manage sources →
              </Link>
            )
          }
        />
      )}
    </>
  );
}
