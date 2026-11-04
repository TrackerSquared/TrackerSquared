import { useEffect, useRef, useState } from "react"
import { useTrackerActions } from "../hooks/useTrackerActions"
import { useToast } from "../context/ToastContext"
import { CountBadge, SectionCard } from "../components/ui/SectionCard"

const ACTION_ICON = (
    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
)

interface TrackerActionsSectionProps {
    trackerId: number
    trackerName?: string
    isActive?: boolean
}

type ActionButtonStatus = "idle" | "success" | "error"

export function TrackerActionsSection({
    trackerId,
    isActive = true,
}: TrackerActionsSectionProps) {
    const {
        actions,
        isLoading,
        runningActionId,
        executeAction,
    } = useTrackerActions(trackerId)
    const toast = useToast()

    const [confirmingActionId, setConfirmingActionId] = useState<string | null>(null)
    const [buttonStatuses, setButtonStatuses] = useState<Record<string, ActionButtonStatus>>({})

    const confirmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const revertTimeoutRefs = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

    useEffect(() => {
        const revertTimers = revertTimeoutRefs.current
        const confirmTimer = confirmTimeoutRef.current
        return () => {
            if (confirmTimer) {
                clearTimeout(confirmTimer)
            }
            // Clear any active revert timers on unmount
            Object.values(revertTimers).forEach((timer) => clearTimeout(timer))
        }
    }, [])

    // Per requirements: completely hide the section if there are no actions or while loading
    if (isLoading || actions.length === 0) {
        return null
    }

    const handleInitialClick = (actionId: string) => {
        setConfirmingActionId(actionId)

        if (confirmTimeoutRef.current) {
            clearTimeout(confirmTimeoutRef.current)
        }
        // Auto-revert confirmation state after 4 seconds
        confirmTimeoutRef.current = setTimeout(() => {
            setConfirmingActionId((current) => (current === actionId ? null : current))
        }, 4000)
    }

    const handleConfirmRun = async (actionId: string, actionName: string) => {
        if (confirmTimeoutRef.current) {
            clearTimeout(confirmTimeoutRef.current)
        }
        setConfirmingActionId(null)

        const result = await executeAction(actionId)

        if (revertTimeoutRefs.current[actionId]) {
            clearTimeout(revertTimeoutRefs.current[actionId])
        }

        if (result.success) {
            setButtonStatuses((prev) => ({ ...prev, [actionId]: "success" }))
            toast.success(`Successfully executed "${actionName}".`)
            revertTimeoutRefs.current[actionId] = setTimeout(() => {
                setButtonStatuses((prev) => ({ ...prev, [actionId]: "idle" }))
            }, 2500)
        } else {
            setButtonStatuses((prev) => ({ ...prev, [actionId]: "error" }))
            toast.error(result.message || `Failed to run "${actionName}"`)
            revertTimeoutRefs.current[actionId] = setTimeout(() => {
                setButtonStatuses((prev) => ({ ...prev, [actionId]: "idle" }))
            }, 3500)
        }
    }

    return (
        <SectionCard
            title="Actions"
            icon={ACTION_ICON}
            badge={<CountBadge count={actions.length} noun="action" />}
        >
                {/* Inactive Tracker Notice (if inactive) */}
                {!isActive && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                        <svg className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                        </svg>
                        <span>Tracker is currently inactive. Actions may fail if credentials or upstream access are inactive.</span>
                    </div>
                )}

                {/* Actions Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {actions.map((action) => {
                        const isRunning = runningActionId === action.id
                        const isConfirming = confirmingActionId === action.id
                        const isAnyRunning = runningActionId !== null
                        const status = buttonStatuses[action.id] || "idle"
                        const actionDisplayName = action.name || action.id

                        return (
                            <div
                                key={action.id}
                                className="bg-slate-50/70 dark:bg-slate-900 hover:bg-white dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4.5 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-4"
                            >
                                {/* Action Info */}
                                <div className="space-y-1.5">
                                    <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm leading-snug">
                                        {actionDisplayName}
                                    </h3>

                                    {action.description && (
                                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                            {action.description}
                                        </p>
                                    )}
                                </div>

                                {/* Fluid Action Button */}
                                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-end">
                                    {isConfirming ? (
                                        <button
                                            type="button"
                                            onClick={() => handleConfirmRun(action.id, actionDisplayName)}
                                            disabled={isRunning || isAnyRunning}
                                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 active:bg-amber-800 transition-all shadow-2xs cursor-pointer"
                                        >
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                            <span>Confirm?</span>
                                        </button>
                                    ) : isRunning ? (
                                        <button
                                            type="button"
                                            disabled
                                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed shadow-2xs"
                                        >
                                            <svg className="w-3.5 h-3.5 animate-spin text-slate-400 dark:text-slate-500" fill="none" viewBox="0 0 24 24">
                                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                            </svg>
                                            <span>Running...</span>
                                        </button>
                                    ) : status === "error" ? (
                                        <button
                                            type="button"
                                            onClick={() => handleInitialClick(action.id)}
                                            disabled={isAnyRunning}
                                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 transition-all shadow-2xs cursor-pointer"
                                        >
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                            <span>Failed</span>
                                        </button>
                                    ) : status === "success" ? (
                                        <button
                                            type="button"
                                            disabled
                                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 shadow-2xs cursor-default"
                                        >
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                            <span>Done!</span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleInitialClick(action.id)}
                                            disabled={isAnyRunning}
                                            className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shadow-2xs cursor-pointer ${
                                                isAnyRunning
                                                    ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                                    : "text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800"
                                            }`}
                                        >
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
                                            </svg>
                                            <span>Run Action</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
        </SectionCard>
    )
}
