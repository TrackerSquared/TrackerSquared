import { useMemo, type ReactNode } from "react"
import { type Automation, hasTimerTrigger, isRepeatingTrigger } from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import { useSettings } from "../../context/SettingsContext"
import { formatCooldown } from "../../utils/binaryUnits"
import { formatTimestamp, getTimestampTooltip } from "../../utils/format"
import { trackerLabel } from "../../utils/trackers"
import { TrackerAvatar } from "../../components/ui/TrackerAvatar"
import { RefreshIcon } from "../../components/ui/icons"
import { ActionCountChip } from "./ActionCountChip"
import { groupActions, lastRun } from "./automationSummary"

const BOLT_ICON = (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
)

// Avatars shown before the rest collapse into "+N".
const MAX_AVATARS = 3

interface AutomationRowProps {
    automation: Automation
    onOpen: (automation: Automation) => void
    // The button at the far right, e.g. delete or unlink.
    trailing: ReactNode
    // Shows the trackers column. Left out on a tracker's own page, where
    // the tracker goes without saying.
    trackersMap?: Map<number, Tracker>
    // Counts only runs on this tracker for "last run".
    trackerId?: number
}

// One automation in the list: what it is, where it runs and what it does,
// without the conditions. Clicking it opens the editor.
export function AutomationRow({ automation, onOpen, trailing, trackersMap, trackerId }: AutomationRowProps) {
    const { settings } = useSettings()
    const isRepeating = isRepeatingTrigger(automation.trigger)
    const isTimer = hasTimerTrigger(automation.trigger)
    const groups = useMemo(() => groupActions(automation.actions), [automation.actions])
    const ranAt = useMemo(() => lastRun(automation, trackerId), [automation, trackerId])

    const linked = (automation.trackers ?? []).map((link) => ({ id: link.tracker_id, tracker: trackersMap?.get(link.tracker_id) }))
    const names = linked.map(({ id, tracker }) => (tracker ? trackerLabel(tracker) : `Tracker #${id}`))

    const schedule = isRepeating
        ? `Every ${formatCooldown(automation.cooldown_seconds)}`
        : isTimer
        ? "Timed trigger"
        : `Cooldown ${formatCooldown(automation.cooldown_seconds).toLowerCase()}`

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={() => onOpen(automation)}
            onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    onOpen(automation)
                }
            }}
            title={`Edit ${automation.name}`}
            className="rounded-2xl border bg-surface border-line hover:border-line-emphasis hover:bg-muted shadow-2xs transition-colors cursor-pointer select-none px-4 py-3 sm:px-5 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
            {/* Name, with the type (shape) and state (colour) beside it */}
            <div className={`flex items-center gap-3 min-w-0 flex-1 sm:flex-none sm:w-72 lg:w-80 ${automation.is_enabled ? "" : "opacity-60"}`}>
                <span
                    title={automation.is_enabled ? "Active" : "Paused"}
                    aria-label={automation.is_enabled ? "Active" : "Paused"}
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                        automation.is_enabled
                            ? "bg-success-soft text-success-fg border-success-line"
                            : "bg-muted text-fg-subtle border-line-strong"
                    }`}
                >
                    {isRepeating ? <RefreshIcon className="w-3.5 h-3.5" strokeWidth={2.2} /> : BOLT_ICON}
                </span>
                <div className="min-w-0">
                    <h3 className="text-sm font-black text-fg tracking-tight truncate">{automation.name}</h3>
                    <p className="text-[11px] font-medium text-fg-subtle truncate">
                        {schedule}
                        {!automation.is_enabled && " · Paused"}
                    </p>
                </div>
            </div>

            {/* Trackers */}
            {trackersMap && (
                <div className="flex items-center gap-2 min-w-0 sm:w-44 shrink-0" title={names.join(", ") || undefined}>
                    {linked.length === 0 ? (
                        <span className="text-xs text-fg-subtle italic">No trackers</span>
                    ) : (
                        <>
                            <div className="flex items-center -space-x-1.5 shrink-0">
                                {linked.slice(0, MAX_AVATARS).map(({ id, tracker }) => (
                                    <TrackerAvatar
                                        key={id}
                                        slug={tracker?.slug}
                                        name={tracker?.name}
                                        label={tracker?.definition?.abbr}
                                        size="xs"
                                        className="ring-2 ring-surface"
                                    />
                                ))}
                            </div>
                            <span className="text-xs font-semibold text-fg-secondary truncate">
                                {linked.length === 1 ? names[0] : linked.length > MAX_AVATARS ? `+${linked.length - MAX_AVATARS} more` : `${linked.length} trackers`}
                            </span>
                        </>
                    )}
                </div>
            )}

            {/* What it does */}
            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                {groups.length === 0 ? (
                    <span className="text-xs text-fg-subtle">No actions</span>
                ) : (
                    groups.map((g) => <ActionCountChip key={g.type} group={g} />)
                )}
            </div>

            {/* Last run, then delete */}
            <div className="flex items-center gap-3 shrink-0 ml-auto">
                <span
                    className="hidden sm:block w-20 text-right text-[11px] font-medium text-fg-subtle tabular-nums truncate"
                    title={ranAt ? `Last ran ${getTimestampTooltip(ranAt, settings.timeFormat)}` : "Hasn't run yet"}
                >
                    {ranAt ? formatTimestamp(ranAt, settings.timeFormat) : "Never run"}
                </span>
                {/* Keep clicks and key presses on the button from opening the editor. */}
                <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {trailing}
                </span>
            </div>
        </div>
    )
}
