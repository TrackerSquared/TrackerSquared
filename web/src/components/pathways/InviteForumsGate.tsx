import { useState } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "../../api/client";
import { useSettings } from "../../context/SettingsContext";
import type { PathwayLinks } from "../../hooks/usePathways";
import { useTrackerProgression } from "../../hooks/useTrackerProgression";
import type { PathwayTrackerDetail } from "../../types/pathways";
import { gateState, unlockOptions, type GateState, type UnlockOption } from "../../utils/inviteForums";
import { flattenRequirements } from "../../utils/pathwayRequirements";
import { trackerPath } from "../../utils/trackers";
import { AnimatedHeight } from "../common/AnimatedHeight";
import { InviteForumsIcon, MilestoneSignpostIcon, UserGroupBadgeIcon } from "../tracker/ProgressionIcons";
import { ErrorBanner } from "../ui/ErrorBanner";
import { SECONDARY_BUTTON_CLASS } from "../ui/buttonStyles";
import { LockIcon } from "./PathwaysIcons";
import { RequirementChecklist } from "./RequirementChecklist";

const INVITE_FORUMS = "inviteForums";

const LOOKS: Record<GateState, { panel: string; icon: string }> = {
    locked: {
        panel: "border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20",
        icon: "text-amber-500 dark:text-amber-400",
    },
    unlocked: {
        panel: "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20",
        icon: "text-emerald-600 dark:text-emerald-400",
    },
    preview: {
        panel: "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30",
        icon: "text-slate-400 dark:text-slate-500",
    },
};

// "A", "A or B", "A, B or C".
function joinNames(names: string[]): string {
    return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

function OptionCard({ option }: { option: UnlockOption }) {
    const { settings } = useSettings();
    const Icon = option.kind === "class" ? UserGroupBadgeIcon : MilestoneSignpostIcon;
    return (
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                {option.name}
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    {option.kind === "milestone" ? "Milestone" : option.track ? `${option.track} track` : "Class"}
                </span>
            </div>
            {option.isEligible && (
                <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">Requirements met · waiting for promotion</p>
            )}
            <RequirementChecklist
                items={flattenRequirements(option.requirements, option.progress, settings.unitSystem)}
                emptyText="No listed requirements"
            />
        </div>
    );
}

// Set as target / Targeted, and a link to the tracker's progression.
function UnlockActions({ detail, links, hasOptions }: { detail: PathwayTrackerDetail; links: PathwayLinks; hasOptions: boolean }) {
    const trackerId = links.trackerIds.get(detail.name);
    const slug = links.trackerSlugs.get(detail.name);
    const { targets, setTarget } = useTrackerProgression(trackerId);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const isTargeted = targets.some((t) => t.target_type === "unlock" && t.target_ref === INVITE_FORUMS);

    const handleSetTarget = async () => {
        setIsSaving(true);
        setError(null);
        try {
            await setTarget(INVITE_FORUMS, "unlock");
        } catch (err) {
            setError(err);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="space-y-3">
            {error != null && <ErrorBanner message={`Couldn't set the target: ${getApiErrorMessage(error)}`} />}
            <div className="flex flex-wrap items-center gap-3">
                {hasOptions &&
                    trackerId != null &&
                    (isTargeted ? (
                        <Link to="/targets" className={SECONDARY_BUTTON_CLASS}>
                            <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                            </svg>
                            Targeted
                        </Link>
                    ) : (
                        <button type="button" onClick={handleSetTarget} disabled={isSaving} className={SECONDARY_BUTTON_CLASS}>
                            {isSaving ? "Setting target..." : "Set as target"}
                        </button>
                    ))}
                {slug && (
                    <Link to={`${trackerPath({ slug })}?tab=progression`} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                        View progression →
                    </Link>
                )}
            </div>
        </div>
    );
}

/**
 * The invite forum access that stands in front of a tracker's invites, shown
 * at the top of its Recruits to list. Locked: open, with what's left and a
 * way to target it. Unlocked: a completed step you can expand. Not a member:
 * which classes it opens at.
 */
export function InviteForumsGate({ detail, links }: { detail: PathwayTrackerDetail; links: PathwayLinks }) {
    const state = gateState(detail);
    const [open, setOpen] = useState(state === "locked");
    const options = unlockOptions(detail);
    const look = LOOKS[state];

    if (state === "preview" && options.length === 0) return null;

    const met = options.find((o) => o.isMet);
    const title =
        state === "locked"
            ? "Unlock invite forums to use these invites"
            : state === "unlocked"
              ? "Invite forum access unlocked"
              : `Invite forums open at ${joinNames(options.map((o) => o.name))}`;
    const subtitle =
        state === "locked"
            ? options.length > 1
                ? `Reach any one of these on ${detail.name}`
                : options.length === 1
                  ? `Reach ${options[0].name} on ${detail.name}`
                  : `Nothing says which class unlocks them on ${detail.name}`
            : state === "unlocked"
              ? met
                  ? `Through ${met.name}`
                  : undefined
              : "What you'd need after joining";

    const icon =
        state === "locked" ? (
            <LockIcon className="w-5 h-5" />
        ) : state === "unlocked" ? (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
        ) : (
            <InviteForumsIcon className="w-5 h-5" />
        );

    return (
        <div className={`rounded-xl border ${look.panel}`}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="w-full flex items-center gap-3 p-3.5 text-left cursor-pointer"
            >
                <span className={`shrink-0 ${look.icon}`}>{icon}</span>
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{title}</span>
                    {subtitle && <span className="block text-xs text-slate-500 dark:text-slate-400">{subtitle}</span>}
                </span>
                <span className="shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {open ? "Hide requirements" : "Show requirements"}
                </span>
                <svg
                    className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="2"
                    stroke="currentColor"
                    aria-hidden="true"
                >
                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
            </button>
            <AnimatedHeight>
                {open && (
                    <div className="px-3.5 pb-3.5 space-y-3">
                        {options.length > 0 ? (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {options.map((o) => (
                                    <OptionCard key={`${o.kind}:${o.name}`} option={o} />
                                ))}
                            </div>
                        ) : (
                            <Link to="/settings?tab=definitions" className={SECONDARY_BUTTON_CLASS}>
                                Edit definitions
                            </Link>
                        )}
                        {state === "locked" && <UnlockActions detail={detail} links={links} hasOptions={options.length > 0} />}
                    </div>
                )}
            </AnimatedHeight>
        </div>
    );
}
