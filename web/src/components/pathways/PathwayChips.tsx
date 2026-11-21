import { Link } from "react-router-dom";
import { CHIP_CLASS } from "../ui/chipStyles";
import { InviteForumsIcon } from "../tracker/ProgressionIcons";
import { isStale } from "../../utils/pathwayRequirements";
import { trackerPath } from "../../utils/trackers";

const EMERALD = "bg-success-soft text-success-strong ring-success-line";
const BLUE = "bg-accent-soft text-accent-strong ring-accent-line";

// "Member" chip, linking to the tracker's own page when it's known.
export function MemberChip({ trackerSlug }: { trackerSlug?: string }) {
    const className = `${CHIP_CLASS} ${BLUE}`;
    if (!trackerSlug) return <span className={className}>Member</span>;
    return (
        <Link to={trackerPath({ slug: trackerSlug })} className={`${className} hover:bg-accent-line transition-colors`} title="Open this tracker">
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

// The same fact as InviteForumsChip as a small icon, for tight lists.
export function InviteForumsMark() {
    const title = "Your current class has invite forum access";
    return (
        <span className="shrink-0 flex items-center text-success-fg" title={title}>
            <InviteForumsIcon className="w-3.5 h-3.5" aria-label={title} role="img" />
        </span>
    );
}

// "Updated Apr 2026", flagged when the thread hasn't been updated for a year.
export function UpdatedLabel({ updated }: { updated: string }) {
    if (!updated) return null;
    const stale = isStale(updated);
    return (
        <span
            className={stale ? "text-warning-fg font-semibold" : "text-fg-subtle"}
            title={stale ? "Not updated for over a year, so it may be out of date" : undefined}
        >
            Updated {updated}
            {stale && " · may be stale"}
        </span>
    );
}
