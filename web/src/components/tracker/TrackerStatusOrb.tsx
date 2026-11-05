import type { ReactNode } from "react";
import type { TrackerHealth } from "../../utils/sources";
import { PROBLEM_ACCENT } from "../ui/chipStyles";

// Only states worth noticing get an orb: paused, stale and failing. Healthy
// trackers stay quiet.
const ORBS = {
  paused: { fill: "bg-slate-400 dark:bg-slate-500", label: "Paused" },
  stale: { fill: PROBLEM_ACCENT.stale.fill, label: "Stale" },
  error: { fill: PROBLEM_ACCENT.error.fill, label: "Failing" },
};

// health is trackerHealth(): null means the tracker is paused.
function orbFor(health: TrackerHealth | null) {
  if (health === null) return ORBS.paused;
  if (health === "stale" || health === "error") return ORBS[health];
  return null;
}

interface TrackerStatusOrbProps {
  health: TrackerHealth | null;
  // The avatar the orb sits on.
  children: ReactNode;
  // The ring matches the surface behind the avatar so the orb looks cut out.
  ringClass?: string;
}

// A status dot on the corner of a tracker's avatar.
export function TrackerStatusOrb({
  health,
  children,
  ringClass = "ring-white dark:ring-slate-900",
}: TrackerStatusOrbProps) {
  const orb = orbFor(health);
  return (
    <span className="relative shrink-0 inline-flex">
      {children}
      {orb && (
        <>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ${ringClass} ${orb.fill}`}
            title={orb.label}
            aria-hidden
          />
          <span className="sr-only">{orb.label}</span>
        </>
      )}
    </span>
  );
}
