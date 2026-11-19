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
import { LockIcon } from "./PathwaysIcons";
import { RequirementChecklist } from "./RequirementChecklist";
import { buttonClass } from "../ui/buttonStyles";
import { Button } from "../ui/Button";
import { CheckIcon, ChevronDownIcon } from "../ui/icons";

const INVITE_FORUMS = "inviteForums";

const LOOKS: Record<GateState, { panel: string; icon: string }> = {
    locked: {
        panel: "border-warning-line bg-warning-soft/60",
        icon: "text-warning-fg",
    },
    unlocked: {
        panel: "border-success-line bg-success-soft/60",
        icon: "text-success-fg",
    },
    preview: {
        panel: "border-line bg-well",
        icon: "text-fg-subtle",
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
        <div className="p-3.5 rounded-xl bg-surface border border-line space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-fg">
                <Icon className="w-4 h-4 text-fg-subtle" />
                {option.name}
                <span className="text-2xs font-medium text-fg-subtle">
                    {option.kind === "milestone" ? "Milestone" : option.track ? `${option.track} track` : "Class"}
                </span>
            </div>
            {option.isEligible && (
                <p className="text-xs font-semibold text-accent-strong">Requirements met · waiting for promotion</p>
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
    const trackerSlug = links.trackerSlugs.get(detail.name);
    const slug = links.trackerSlugs.get(detail.name);
    const { targets, setTarget } = useTrackerProgression(trackerSlug);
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
                    trackerSlug != null &&
                    (isTargeted ? (
                        <Link to="/targets" className={buttonClass("secondary")}>
                            <CheckIcon className="w-3.5 h-3.5 text-success-fg" strokeWidth={3} />
                            Targeted
                        </Link>
                    ) : (
                        <Button onClick={handleSetTarget} disabled={isSaving}>
                            {isSaving ? "Setting target..." : "Set as target"}
                        </Button>
                    ))}
                {slug && (
                    <Link to={`${trackerPath({ slug })}?tab=progression`} className="text-xs font-semibold text-accent-fg hover:underline">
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
                    <span className="block text-sm font-bold text-fg">{title}</span>
                    {subtitle && <span className="block text-xs text-fg-muted">{subtitle}</span>}
                </span>
                <span className="shrink-0 text-xs font-semibold text-fg-muted">
                    {open ? "Hide requirements" : "Show requirements"}
                </span>
                <ChevronDownIcon className={`w-4 h-4 shrink-0 text-fg-subtle transition-transform ${open ? "rotate-180" : ""}`} />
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
                            <Link to="/settings?tab=definitions" className={buttonClass("secondary")}>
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
