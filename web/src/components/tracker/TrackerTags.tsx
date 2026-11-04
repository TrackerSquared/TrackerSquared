import type { Source, Tracker } from "../../types/tracker";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../ui/chipStyles";
import { SourceChips } from "./SourceChips";
import { UserGroupBadge } from "./UserGroupBadge";

interface TrackerTagsProps {
  tracker: Tracker;
  sources: Source[];
  className?: string;
}

// The tags shown under a tracker's name: rank, "Inactive" (active trackers get
// no tag), then its sources. Wraps rather than squeezing the name.
export function TrackerTags({ tracker, sources, className = "" }: TrackerTagsProps) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {tracker.last_group_event && (
        <UserGroupBadge
          groupName={tracker.last_group_event.to_group}
          timestamp={tracker.last_group_event.timestamp}
          size="xs"
        />
      )}
      {!tracker.is_active && (
        <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`} title="Paused: nothing syncs and no warnings are shown">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500" />
          Inactive
        </span>
      )}
      <SourceChips sources={sources} />
    </div>
  );
}
