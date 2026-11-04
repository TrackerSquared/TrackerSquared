import React, { type ReactNode } from "react"
import type { AutomationAction } from "../../types/automation"

import type { TrackerAction } from "../../types/tracker"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"

const BELL_ICON = (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
    </svg>
)

// The same lightning bolt as the Actions card on the tracker page.
const BOLT_ICON = (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
)

interface ActionSummaryBadgeProps {
    action: AutomationAction
    trackerName?: string
    trackerActions?: TrackerAction[]
}

function formatActionLabel(
    action: AutomationAction,
    trackerName?: string,
    trackerActions?: TrackerAction[]
): { icon: ReactNode; title: string; subtitle?: string; color: string } {
    switch (action.action_type) {
        case "notification": {
            const msg = action.action_payload?.message || "Notification"
            return {
                icon: BELL_ICON,
                title: "Notification",
                subtitle: msg.length > 30 ? `${msg.slice(0, 30)}...` : msg,
                color: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60",
            }
        }
        case "prowlarr": {
            if (action.action_target === "set_tracker_active") {
                const isActive = action.action_payload?.set_active !== "false"
                const targetTracker = action.action_payload?.tracker_id
                const trackerLabel =
                    action.action_payload?.tracker_name ||
                    (targetTracker && trackerName ? trackerName : targetTracker ? `Tracker #${targetTracker}` : "Triggering Tracker")
                return {
                    icon: <IntegrationLogo name="prowlarr" size="xs" />,
                    title: "Prowlarr",
                    subtitle: `${isActive ? "Enable" : "Disable"} for ${trackerLabel}`,
                    color: "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/60",
                }
            }
            if (action.action_target === "set_indexer_active") {
                const isActive = action.action_payload?.set_active !== "false"
                const idxId = action.action_payload?.tracker_prowlarr_id || "?"
                const idxName = action.action_payload?.indexer_name
                return {
                    icon: <IntegrationLogo name="prowlarr" size="xs" />,
                    title: "Prowlarr Indexer",
                    subtitle: `${isActive ? "Enable" : "Disable"} ${idxName || `#${idxId}`}`,
                    color: "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/60",
                }
            }
            if (action.action_target === "set_sync_profile") {
                const profileId = action.action_payload?.sync_profile_id || "?"
                const idxId = action.action_payload?.tracker_prowlarr_id || "?"
                const idxName = action.action_payload?.indexer_name
                return {
                    icon: <IntegrationLogo name="prowlarr" size="xs" />,
                    title: "Prowlarr Profile",
                    subtitle: `Set profile #${profileId} on ${idxName || `#${idxId}`}`,
                    color: "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/60",
                }
            }
            return {
                icon: <IntegrationLogo name="prowlarr" size="xs" />,
                title: "Prowlarr",
                subtitle: String(action.action_target),
                color: "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/60",
            }
        }
        case "tracker": {
            const matched = trackerActions?.find((a) => a.id === action.action_target)
            const displayName = matched?.name || action.action_payload?.action_name || action.action_target
            return {
                icon: BOLT_ICON,
                title: "Tracker Action",
                subtitle: displayName,
                color: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60",
            }
        }
        default: {
            return {
                icon: "▶",
                title: String(action.action_type),
                subtitle: String(action.action_target),
                color: "bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
            }
        }
    }
}

export function ActionSummaryBadge({
    action,
    trackerName,
    trackerActions,
}: ActionSummaryBadgeProps): React.ReactElement {
    const { icon, title, subtitle, color } = formatActionLabel(action, trackerName, trackerActions)

    return (
        <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border shadow-2xs ${color}`}
            title={subtitle ? `${title}: ${subtitle}` : title}
        >
            <span className="flex items-center text-xs">{icon}</span>
            <span className="font-bold">{title}</span>
            {subtitle && (
                <>
                    <span className="opacity-40">•</span>
                    <span className="font-medium truncate max-w-[160px]">{subtitle}</span>
                </>
            )}
        </span>
    )
}

export function ActionSummaryList({
    actions,
    trackerName,
    trackerActions,
}: {
    actions: AutomationAction[]
    trackerName?: string
    trackerActions?: TrackerAction[]
}): React.ReactElement {
    if (!actions || actions.length === 0) {
        return (
            <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
                No actions configured
            </span>
        )
    }

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {actions.map((act, index) => (
                <ActionSummaryBadge
                    key={index}
                    action={act}
                    trackerName={trackerName}
                    trackerActions={trackerActions}
                />
            ))}
        </div>
    )
}
