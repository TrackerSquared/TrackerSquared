import { useState, useRef, useEffect } from "react"
import { type Automation, hasTimerTrigger } from "../../types/automation"
import { TriggerSummaryBadge } from "./TriggerSummaryBadge"
import { ActionSummaryList } from "./ActionSummaryBadge"
import { formatCooldown } from "../../utils/binaryUnits"
import { formatTimestamp, getTimestampTooltip } from "../../utils/format"
import { useSettings } from "../../context/SettingsContext"
import { useToast } from "../../context/ToastContext"

import type { TrackerAction } from "../../types/tracker"

interface TrackerAutomationCardProps {
    automation: Automation
    trackerId: number
    trackerName?: string
    trackerActions?: TrackerAction[]
    runningActionId: string | null
    onToggleActive: (id: number, currentEnable: boolean) => Promise<{ success: boolean; message?: string }>
    onTestRun: (id: number) => Promise<{ success: boolean; message?: string }>
    onUnlink: (id: number) => Promise<{ success: boolean; message?: string }>
    onEdit: (automation: Automation) => void
}

export function TrackerAutomationCard({
    automation,
    trackerId,
    trackerName,
    trackerActions = [],
    runningActionId,
    onToggleActive,
    onTestRun,
    onUnlink,
    onEdit,
}: TrackerAutomationCardProps) {
    const { settings } = useSettings()
    const toast = useToast()
    const [actionRunning, setActionRunning] = useState<string | null>(null)
    const [isConfirmingUnlink, setIsConfirmingUnlink] = useState(false)
    const unlinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        return () => {
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        }
    }, [])

    const isToggleRunning = actionRunning === `toggle-${automation.id}` || runningActionId === `toggle-${automation.id}`
    const isTestRunning = actionRunning === `test-${automation.id}` || runningActionId === `test-${automation.id}`
    const isUnlinkRunning = actionRunning === `unlink-${automation.id}` || runningActionId === `unlink-${automation.id}`
    const isAnyRunning = actionRunning !== null || runningActionId !== null

    const trackerLink = automation.trackers?.find((t) => t.tracker_id === trackerId)
    const lastTriggeredDate = trackerLink?.last_triggered
    const hasTriggered = lastTriggeredDate && !lastTriggeredDate.startsWith("0001-01-01")

    const handleUnlinkClick = async () => {
        if (!isConfirmingUnlink) {
            setIsConfirmingUnlink(true)
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
            unlinkTimerRef.current = setTimeout(() => setIsConfirmingUnlink(false), 4000)
            return
        }
        if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        setIsConfirmingUnlink(false)
        setActionRunning(`unlink-${automation.id}`)
        await onUnlink(automation.id)
        setActionRunning(null)
    }

    const handleTestClick = async () => {
        setActionRunning(`test-${automation.id}`)
        try {
            const res = await onTestRun(automation.id)
            if (res.success) {
                toast.success(`Dispatched "${automation.name}"`)
            } else {
                toast.error(res.message || `Failed to dispatch "${automation.name}"`)
            }
        } finally {
            setActionRunning(null)
        }
    }

    const isRepeating = automation.trigger?.operator === "TRUE"
    const isTimer = hasTimerTrigger(automation.trigger)

    return (
        <div
            className={`w-full rounded-2xl p-4 sm:p-5 border transition-all shadow-2xs hover:shadow-xs ${
                automation.is_enabled
                    ? "bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    : "bg-slate-50/70 dark:bg-slate-950/60 border-slate-200/70 dark:border-slate-800/70 opacity-90 hover:opacity-100 hover:bg-white dark:hover:bg-slate-900"
            }`}
        >
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 lg:gap-0">
                {/* 1. Identity & Status (Left Column) */}
                <div className="flex flex-col items-start text-left space-y-1 w-full lg:w-44 xl:w-48 shrink-0 min-w-0 lg:pr-4">
                    <div className="flex items-center gap-1.5 w-full">
                        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm tracking-tight truncate max-w-full" title={automation.name}>
                            {automation.name}
                        </h3>
                    </div>

                    <div className="flex flex-col gap-0.5 text-[11px] text-slate-400 dark:text-slate-400 font-medium">
                        {!isTimer && (
                            <span>
                                {isRepeating
                                    ? `Repeats every: ${formatCooldown(automation.cooldown_seconds)}`
                                    : `Cooldown: ${formatCooldown(automation.cooldown_seconds)}`}
                            </span>
                        )}
                        <span title={hasTriggered ? getTimestampTooltip(lastTriggeredDate, settings.timeFormat) : undefined}>
                            Last ran: {hasTriggered ? formatTimestamp(lastTriggeredDate, settings.timeFormat) : "Never"}
                        </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                        <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                automation.is_enabled
                                    ? isRepeating
                                        ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30"
                                        : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-400/20 dark:ring-slate-700/50"
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                    automation.is_enabled ? (isRepeating ? "bg-amber-500 animate-pulse" : "bg-emerald-500 animate-pulse") : "bg-slate-400 dark:bg-slate-600"
                                }`}
                            />
                            {automation.is_enabled ? (isRepeating ? "Repeating" : "Active") : "Paused"}
                        </span>

                        <button
                            type="button"
                            onClick={() => onEdit(automation)}
                            className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline cursor-pointer"
                        >
                            Edit
                        </button>
                    </div>
                </div>

                {/* 2. Middle Sections: Trigger and Actions */}
                <div className="w-full flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-0 items-center">
                    {/* Trigger Condition */}
                    <div className="flex flex-col items-start sm:items-center justify-center text-left sm:text-center space-y-1.5 lg:px-4 lg:border-l lg:border-slate-200/60 dark:lg:border-slate-800/80">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            {isRepeating ? "SCHEDULE" : "Trigger Condition"}
                        </span>
                        <div>
                            {isRepeating ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200/80 dark:border-amber-900/50 shadow-2xs">
                                    <svg className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                    </svg>
                                    <span>Repeats every {formatCooldown(automation.cooldown_seconds)}</span>
                                </span>
                            ) : (
                                <TriggerSummaryBadge trigger={automation.trigger} />
                            )}
                        </div>
                    </div>

                    {/* Actions Dispatched */}
                    <div className="flex flex-col items-start sm:items-center justify-center text-left sm:text-center space-y-1.5 sm:border-l sm:border-slate-200/60 dark:sm:border-slate-800/80 px-4">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            Dispatched Actions
                        </span>
                        <div>
                            <ActionSummaryList
                                actions={automation.actions}
                                trackerName={trackerName}
                                trackerActions={trackerActions}
                            />
                        </div>
                    </div>
                </div>

                {/* 3. Actions (Right Column) */}
                <div className="flex flex-col items-center sm:items-end w-full lg:w-32 xl:w-36 shrink-0 lg:border-l lg:border-slate-200/60 dark:lg:border-slate-800/80 lg:pl-4">
                    <div className="flex flex-col items-center space-y-1.5">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                            Actions
                        </span>
                        <div className="flex flex-col items-center gap-1.5 w-full">
                            {/* Toggle Button */}
                            <button
                                type="button"
                                onClick={() => onToggleActive(automation.id, automation.is_enabled)}
                                disabled={isAnyRunning}
                                className={`w-24 inline-flex items-center justify-center gap-1.5 py-1 rounded-xl text-xs font-semibold transition-all shadow-2xs cursor-pointer ${
                                    isToggleRunning
                                        ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                        : automation.is_enabled
                                        ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 border border-rose-200 dark:border-rose-800/60 active:bg-rose-200"
                                        : "text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 border border-blue-600"
                                }`}
                            >
                                {isToggleRunning ? "..." : automation.is_enabled ? "Disable" : "Enable"}
                            </button>

                            {/* Test Button */}
                            <button
                                type="button"
                                onClick={handleTestClick}
                                disabled={isAnyRunning}
                                className="w-24 inline-flex items-center justify-center gap-1 py-1 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 shadow-2xs transition cursor-pointer"
                            >
                                {isTestRunning ? (
                                    <svg className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                    </svg>
                                ) : (
                                    <span>Test Run</span>
                                )}
                            </button>

                            {/* Unlink Button */}
                            <button
                                type="button"
                                onClick={handleUnlinkClick}
                                disabled={isAnyRunning}
                                title="Unlink automation from this tracker"
                                className={`w-24 inline-flex items-center justify-center gap-1 py-1 rounded-xl text-xs font-medium transition-all shadow-2xs cursor-pointer border ${
                                    isConfirmingUnlink
                                        ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600 font-semibold shadow-rose-950/10"
                                        : "text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 hover:text-slate-800 dark:hover:text-slate-200"
                                }`}
                            >
                                {isUnlinkRunning ? (
                                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                    </svg>
                                ) : isConfirmingUnlink ? (
                                    "Confirm?"
                                ) : (
                                    <span>Unlink</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
