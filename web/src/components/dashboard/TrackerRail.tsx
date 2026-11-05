import { useMemo } from "react";
import { Link } from "react-router-dom";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { PROBLEM_ACCENT } from "../ui/chipStyles";
import { trackerHealth, type TrackerHealth } from "../../utils/sources";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import type { WidgetProps } from "./types";

// Full class names so Tailwind can find them.
const HEALTH_DOT: Record<TrackerHealth, string> = {
  ok: "bg-emerald-500",
  new: "bg-sky-500",
  none: "bg-slate-400",
  stale: PROBLEM_ACCENT.stale.fill,
  error: PROBLEM_ACCENT.error.fill,
};

const HEALTH_TEXT: Record<TrackerHealth, string> = {
  ok: "Healthy",
  new: "Waiting for first sync",
  none: "No sources enabled",
  stale: "Stale",
  error: "Failing",
};

// A strip of every tracker, each a quick link to its page, with a dot for its
// health. Paused trackers are dimmed. Names show when the tile is wide enough;
// otherwise it's just the icons, and it scrolls sideways if even those don't fit.
export function TrackerRail({ trackersWithStats }: WidgetProps) {
  const entries = useMemo(
    () =>
      trackersWithStats
        .map(({ tracker, sources }) => ({ tracker, label: trackerLabel(tracker), health: trackerHealth(tracker.is_active, sources) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [trackersWithStats]
  );

  return (
    <nav
      aria-label="Trackers"
      className="@container h-full flex items-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs"
    >
      <div className="w-full flex items-center gap-1.5 @3xl:gap-2 px-3 py-3 overflow-x-auto [scrollbar-width:thin] [scrollbar-color:var(--color-slate-300)_transparent] dark:[scrollbar-color:var(--color-slate-700)_transparent]">
        {entries.map(({ tracker, label, health }) => (
          <Link
            key={tracker.id}
            to={trackerPath(tracker)}
            title={`${tracker.name}: ${health ? HEALTH_TEXT[health] : "Paused"}`}
            className={`shrink-0 inline-flex items-center gap-2 h-10 px-1 @3xl:pl-1.5 @3xl:pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-white dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              health === null ? "opacity-50" : ""
            }`}
          >
            <span className="relative">
              <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="xs" />
              {health && (
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-slate-50 dark:ring-slate-800 ${HEALTH_DOT[health]}`}
                  aria-hidden
                />
              )}
            </span>
            <span className="hidden @3xl:inline text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{label}</span>
          </Link>
        ))}
        <Link
          to="/trackers"
          className="shrink-0 ml-auto pl-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
        >
          Manage →
        </Link>
      </div>
    </nav>
  );
}
