import { Link } from "react-router-dom";
import type { Unlock } from "../../types/tracker";
import { usePathwayTrackers } from "../../hooks/usePathways";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { UnlockIcon } from "./ProgressionIcons";

const SIZES = {
    xs: {
        pill: "gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border-slate-200/50 dark:border-slate-700/40",
        icon: "w-3 h-3",
    },
    sm: {
        pill: "gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border-slate-200/70 dark:border-slate-700/60",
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
    const className = `inline-flex items-center border bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 ${styles.pill}`;
    const content = (
        <>
            <UnlockIcon unlockType={unlock.type} className={`${styles.icon} text-amber-500 dark:text-amber-400`} />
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
                className={`${className} hover:border-blue-300 dark:hover:border-blue-700 hover:text-blue-700 dark:hover:text-blue-300 transition-colors`}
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
