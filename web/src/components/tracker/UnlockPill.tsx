import { Link } from "react-router-dom";
import type { Unlock } from "../../types/tracker";
import { usePathwayTrackers } from "../../hooks/usePathways";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { UnlockIcon } from "./ProgressionIcons";

const SIZES = {
    xs: {
        pill: "gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border-line-strong",
        icon: "w-3 h-3",
    },
    sm: {
        pill: "gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border-line-strong",
        icon: "w-3.5 h-3.5",
    },
};

interface UnlockPillProps {
    unlock: Unlock;
    // The tracker's definition name. With it, Invite Forums links to the
    // tracker's Pathways page, when the tracker is in the pathways data.
    definitionName?: string;
    size?: keyof typeof SIZES;
}

// A perk a class or milestone unlocks, e.g. "Invite Forums".
export function UnlockPill({ unlock, definitionName, size = "xs" }: UnlockPillProps) {
    const { findByName } = usePathwayTrackers();
    const info = getUnlockInfo(unlock);
    const styles = SIZES[size];
    const className = `inline-flex items-center border bg-well text-fg-secondary ${styles.pill}`;
    const content = (
        <>
            <UnlockIcon unlockType={unlock.type} className={`${styles.icon} text-warning-fg`} />
            <span>{info.title}</span>
        </>
    );

    const pathwayName = unlock.type === "inviteForums" ? findByName(definitionName)?.name : undefined;
    if (pathwayName) {
        return (
            <Link
                to={pathwayTrackerPath(pathwayName)}
                // The pill can sit inside a clickable row or card.
                onClick={(e) => e.stopPropagation()}
                title={`${info.description} See where ${pathwayName} recruits to.`}
                className={`${className} hover:border-accent-line hover:text-accent-strong transition-colors`}
            >
                {content}
            </Link>
        );
    }

    return (
        <span title={info.description || info.title} className={className}>
            {content}
        </span>
    );
}
