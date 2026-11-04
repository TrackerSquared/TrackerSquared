import { useState, useRef, useEffect } from "react"
import { Link } from "react-router-dom"
import { type Automation, hasTimerTrigger } from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import { TriggerSummaryBadge } from "./TriggerSummaryBadge"
import { ActionSummaryList } from "./ActionSummaryBadge"
import { formatCooldown } from "../../utils/binaryUnits"
import { useToast } from "../../context/ToastContext"
import { trackerLabel, trackerPath } from "../../utils/trackers"

interface AutomationCardProps {
    automation: Automation
    trackersMap: Map<number, Tracker>
    runningActionId: string | null
    onToggleEnabled: (id: number, currentEnabled: boolean) => Promise<{ success: boolean; message?: string }>
    onTestRun: (id: number) => Promise<{ success: boolean; message?: string }>
    onDelete: (id: number) => Promise<{ success: boolean; message?: string }>
    onEdit: (automation: Automation) => void
    onOpenLinkModal: (automation: Automation) => void
    isSelected?: boolean
}

export function AutomationCard({
    automation,
    trackersMap,
    runningActionId,
    onToggleEnabled,
    onTestRun,
    onDelete,
    onEdit,
    onOpenLinkModal,
    isSelected = false,
}: AutomationCardProps) {
    const toast = useToast()
    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
    const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        return () => {
            if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
        }
    }, [])

    const isRepeating = automation.trigger?.operator === "TRUE"
    const isTimer = hasTimerTrigger(automation.trigger)
    const isToggleRunning = runningActionId === `toggle-${automation.id}`
    const isTestRunning = runningActionId === `test-${automation.id}`
    const isDeleteRunning = runningActionId === `delete-${automation.id}`

    const handleTest = async () => {
        const result = await onTestRun(automation.id)
        if (result.success) {
            toast.success(`Dispatched "${automation.name}"`)
        } else {
            toast.error(result.message || `Failed to dispatch "${automation.name}"`)
        }
    }

    const handleDelete = async () => {
        if (!isConfirmingDelete) {
            setIsConfirmingDelete(true)
            if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
            deleteTimerRef.current = setTimeout(() => setIsConfirmingDelete(false), 4000)
            return
        }
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
        setIsConfirmingDelete(false)
        await onDelete(automation.id)
    }

    const linkedTrackerIds = automation.trackers?.map((t) => t.tracker_id) || []

    return (
        <div
            className={`w-full rounded-2xl p-5 border transition-all shadow-2xs hover:shadow-xs flex flex-col justify-between gap-4 ${
                isSelected
                    ? "bg-white dark:bg-slate-900 border-blue-500 dark:border-blue-500 ring-2 ring-blue-500/20 shadow-md"
                    : automation.is_enabled
                    ? "bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    : "bg-slate-50/70 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-800/80 opacity-90 hover:opacity-100 hover:bg-white dark:hover:bg-slate-900"
            }`}
        >
            {/* 1. Header: Name, Status, Cooldown, and Toggle */}
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                            automation.is_enabled
                                ? isRepeating
                                    ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60"
                                    : "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700"
                        }`}
                    >
                        {isRepeating ? (
                            <svg className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
                            </svg>
                        )}
                    </div>

                    <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm tracking-tight truncate" title={automation.name}>
                                {automation.name}
                            </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                            {!isTimer && (
                                <>
                                    <span>
                                        {isRepeating
                                            ? `Repeats every ${formatCooldown(automation.cooldown_seconds)}`
                                            : `Cooldown: ${formatCooldown(automation.cooldown_seconds)}`}
                                    </span>
                                    <span>•</span>
                                </>
                            )}
                            <span>{linkedTrackerIds.length} tracker{linkedTrackerIds.length === 1 ? "" : "s"}</span>
                        </div>
                    </div>
                </div>

                {/* Status Toggle Button */}
                <button
                    type="button"
                    onClick={() => onToggleEnabled(automation.id, automation.is_enabled)}
                    disabled={isToggleRunning}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                        isToggleRunning
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed"
                            : automation.is_enabled
                            ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 shadow-2xs"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-400/20 dark:ring-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                >
                    <span
                        className={`w-1.5 h-1.5 rounded-full ${
                            automation.is_enabled ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                        }`}
                    />
                    {isToggleRunning ? "..." : automation.is_enabled ? "Active" : "Paused"}
                </button>
            </div>

            {/* 2. IF / THEN Workflow Section */}
            <div className="space-y-2.5 p-3 rounded-xl bg-slate-50/70 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800/80">
                {/* Trigger */}
                <div className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                        {isRepeating ? "SCHEDULE" : "IF Condition"}
                    </span>
                    <div>
                        {isRepeating ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs">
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

                <div className="border-t border-slate-200/50 dark:border-slate-800/70" />

                {/* Actions */}
                <div className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
                        THEN Dispatch
                    </span>
                    <ActionSummaryList actions={automation.actions} />
                </div>
            </div>

            {/* 3. Linked Trackers Row */}
            <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1">
                        Trackers:
                    </span>
                    {linkedTrackerIds.length === 0 ? (
                        <span className="text-xs text-slate-400 dark:text-slate-500 italic">No trackers linked</span>
                    ) : (
                        linkedTrackerIds.map((id) => {
                            const tracker = trackersMap.get(id)
                            const label = tracker ? trackerLabel(tracker) : `#${id}`
                            // Linked trackers load separately; until they do there's no slug to link to.
                            if (!tracker) {
                                return (
                                    <span key={id} className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md">
                                        {label}
                                    </span>
                                )
                            }
                            return (
                                <Link
                                    key={id}
                                    to={trackerPath(tracker)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 px-2 py-0.5 rounded-md shadow-2xs truncate max-w-[120px] transition-colors cursor-pointer"
                                    title={tracker?.name ? `View ${tracker.name}` : `View tracker #${id}`}
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                                    {label}
                                </Link>
                            )
                        })
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => onOpenLinkModal(automation)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline shrink-0 cursor-pointer"
                >
                    + Manage
                </button>
            </div>

            {/* 4. Bottom Action Bar */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                {/* Test Feedback or Trigger button */}
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleTest}
                        disabled={isTestRunning}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs transition cursor-pointer"
                    >
                        {isTestRunning ? (
                            <svg className="w-3.5 h-3.5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                            </svg>
                        ) : (
                            <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
                            </svg>
                        )}
                        <span>Test Run</span>
                    </button>
                </div>

                <div className="flex items-center gap-1.5">
                    {/* Edit button */}
                    <button
                        type="button"
                        onClick={() => onEdit(automation)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-xl transition cursor-pointer"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
                        </svg>
                        <span>Edit</span>
                    </button>

                    {/* Delete button */}
                    <button
                        type="button"
                        onClick={handleDelete}
                        disabled={isDeleteRunning}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl transition cursor-pointer ${
                            isConfirmingDelete
                                ? "bg-rose-600 text-white shadow-2xs font-bold"
                                : "text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        }`}
                    >
                        {isConfirmingDelete ? "Confirm?" : "Delete"}
                    </button>
                </div>
            </div>
        </div>
    )
}
