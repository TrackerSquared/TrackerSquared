import { Link } from "react-router-dom";
import { CHIP_CLASS } from "../ui/chipStyles";
import { isStale } from "../../utils/pathwayRequirements";
import { trackerPath } from "../../utils/trackers";

const EMERALD = "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-emerald-600/20 dark:ring-emerald-500/30";
const BLUE = "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 ring-blue-600/20 dark:ring-blue-500/30";

// "Member" chip, linking to the tracker's own page when it's known.
export function MemberChip({ trackerSlug }: { trackerSlug?: string }) {
    const className = `${CHIP_CLASS} ${BLUE}`;
    if (!trackerSlug) return <span className={className}>Member</span>;
    return (
        <Link to={trackerPath({ slug: trackerSlug })} className={`${className} hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors`} title="Open this tracker">
            Member
        </Link>
    );
}

export function InviteForumsChip() {
    return (
        <span className={`${CHIP_CLASS} ${EMERALD}`} title="Your current class has invite forum access">
            Invite forums
        </span>
    );
}

// "Updated Apr 2026", flagged when the thread hasn't been updated for a year.
export function UpdatedLabel({ updated }: { updated: string }) {
    if (!updated) return null;
    const stale = isStale(updated);
    return (
        <span
            className={stale ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-slate-400 dark:text-slate-500"}
            title={stale ? "Not updated for over a year, so it may be out of date" : undefined}
        >
            Updated {updated}
            {stale && " · may be stale"}
        </span>
    );
}
