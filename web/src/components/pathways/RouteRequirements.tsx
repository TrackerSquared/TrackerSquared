import { useSettings } from "../../context/SettingsContext";
import type { Route } from "../../types/pathways";
import {
    flattenRequirements,
    inviteContext,
    withoutClassRequirements,
} from "../../utils/pathwayRequirements";
import { RequirementChecklist } from "./RequirementChecklist";
import { UserGroupBadgeIcon } from "../tracker/ProgressionIcons";

function Heading({ children }: { children: React.ReactNode }) {
    return <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{children}</h4>;
}

// The class a route needs. With progress, it says whether you hold one and,
// if not, what's left for each class that would do.
function ClassRequirement({ route }: { route: Route }) {
    const { settings } = useSettings();
    const groups = route.required_groups ?? [];
    if (groups.length === 0) return null;

    const progression = route.progress?.group_progression ?? [];
    const held = route.progress ? progression.find((g) => g.is_met) : undefined;

    if (held) {
        return (
            <div className="space-y-1.5">
                <Heading>Class</Heading>
                <div className="flex items-center gap-2 text-xs">
                    <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-label="Met">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    <span className="text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">{held.name}</span> or better held
                    </span>
                </div>
            </div>
        );
    }

    // Requirements met, but the tracker hasn't promoted you yet. The backend
    // only sends the eligible classes then.
    const eligible = route.progress ? progression.find((g) => g.is_eligible) : undefined;
    if (eligible) {
        return (
            <div className="space-y-1.5">
                <Heading>Class</Heading>
                <div className="flex items-center gap-2 text-xs">
                    <svg className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-label="Eligible">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    <span className="text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">{eligible.name}</span> requirements met · waiting for promotion
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            <Heading>{groups.length === 1 ? "Class needed" : "One of these classes"}</Heading>
            <div className="space-y-2.5">
                {groups.map((group) => {
                    const progress = route.progress ? progression.find((g) => g.name === group.name) : undefined;
                    const items = flattenRequirements(
                        group.requirements,
                        progress ? { remaining: progress.remaining, failed: progress.failed_to_check } : null,
                        settings.unitSystem
                    );
                    return (
                        <div key={group.name} className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                <UserGroupBadgeIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                {group.name}
                                {group.track && (
                                    <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">{group.track} track</span>
                                )}
                            </div>
                            <div className="pl-5">
                                <RequirementChecklist items={items} emptyText="No listed requirements" />
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/**
 * Everything one invite asks for: the class, then the invite's own
 * requirements. Shows progress when the route has it (you're in the tracker
 * it starts from), otherwise the plain requirements.
 */
export function RouteRequirements({ route }: { route: Route }) {
    const { settings } = useSettings();
    const hasClasses = (route.required_groups ?? []).length > 0;
    const requirements = hasClasses ? withoutClassRequirements(route.invite.metric_requirements) : route.invite.metric_requirements;
    const items = flattenRequirements(requirements, inviteContext(route), settings.unitSystem);

    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <ClassRequirement route={route} />
            <div className="space-y-1.5">
                <Heading>Invite requirements</Heading>
                <RequirementChecklist
                    items={items}
                    emptyText={route.invite.invite_forums ? "Invite forum access" : "Nothing beyond the class"}
                />
            </div>
        </div>
    );
}
