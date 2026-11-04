import { useState } from "react"
import type { Automation } from "../../types/automation"
import { useTrackerAutomations } from "../../hooks/useTrackerAutomations"
import { useTrackerActions } from "../../hooks/useTrackerActions"
import { useToast } from "../../context/ToastContext"
import { TrackerAutomationCard } from "./TrackerAutomationCard"
import { AutomationDrawer } from "./AutomationDrawer"
import { LinkTrackersDrawer } from "./LinkTrackersDrawer"
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard"
import { ICON_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../../components/ui/buttonStyles"
import { LINK_ICON, PLUS_ICON, REFRESH_ICON } from "../../components/ui/sectionIcons"

const AUTOMATION_ICON = (
    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
    </svg>
)

interface TrackerAutomationsSectionProps {
    trackerId: number
    trackerName?: string
}

export function TrackerAutomationsSection({ trackerId, trackerName }: TrackerAutomationsSectionProps) {
    const {
        automations,
        isLoading,
        error,
        runningActionId,
        refetch,
        toggleEnabled,
        unlink,
        runTest,
    } = useTrackerAutomations(trackerId)

    const { actions: trackerActions } = useTrackerActions(trackerId)
    const toast = useToast()

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false)
    const [editingAutomation, setEditingAutomation] = useState<Automation | null>(null)

    const handleToggleActive = async (id: number, currentEnable: boolean) => {
        const auto = automations.find((a) => a.id === id)
        const name = auto?.name || `Automation #${id}`
        const result = await toggleEnabled(id, currentEnable)
        if (result.success) {
            toast.success(`Successfully updated status for "${name}".`)
        } else {
            toast.error(result.message || "An unexpected error occurred.")
        }
        return result
    }

    const handleUnlink = async (id: number) => {
        const auto = automations.find((a) => a.id === id)
        const name = auto?.name || `Automation #${id}`
        const result = await unlink(id)
        if (result.success) {
            toast.success(`Removed "${name}" from ${trackerName || "this tracker"}.`)
        } else {
            toast.error(result.message || "Could not unlink automation.")
        }
        return result
    }

    const handleTestRun = async (id: number) => {
        const auto = automations.find((a) => a.id === id)
        const name = auto?.name || `Automation #${id}`
        const result = await runTest(id)
        if (result.success) {
            toast.success(`Triggered test execution for "${name}" on ${trackerName || "this tracker"}.`)
        } else {
            toast.error(result.message || "Could not execute automation test.")
        }
        return result
    }

    const newButton = (
        <button type="button" onClick={() => setIsCreateModalOpen(true)} className={PRIMARY_BUTTON_CLASS}>
            {PLUS_ICON}
            <span>New Automation</span>
        </button>
    )
    const linkButton = (
        <button type="button" onClick={() => setIsLinkModalOpen(true)} className={SECONDARY_BUTTON_CLASS}>
            {LINK_ICON}
            <span>Link Existing</span>
        </button>
    )
    const hasAutomations = automations.length > 0

    return (
        <>
            <SectionCard
                title="Automations"
                icon={AUTOMATION_ICON}
                badge={hasAutomations && <CountBadge count={automations.length} noun="rule" />}
                actions={
                    hasAutomations && (
                        <>
                            {newButton}
                            {linkButton}
                            <button type="button" onClick={refetch} title="Refresh automations" className={ICON_BUTTON_CLASS}>
                                {REFRESH_ICON}
                            </button>
                        </>
                    )
                }
            >
                {isLoading && !hasAutomations ? (
                    <SectionSkeleton />
                ) : !hasAutomations ? (
                    <SectionEmpty
                        message="Run Prowlarr changes, tracker actions or notifications automatically when this tracker meets a condition."
                        action={
                            <>
                                {newButton}
                                {linkButton}
                            </>
                        }
                    />
                ) : (
                    <>
                        {error && (
                            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
                                <span>Failed to refresh automations: {error.message}</span>
                                <button
                                    type="button"
                                    onClick={refetch}
                                    className="font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        <div className="space-y-3">
                            {automations.map((auto) => (
                                <TrackerAutomationCard
                                    key={auto.id}
                                    automation={auto}
                                    trackerId={trackerId}
                                    trackerName={trackerName}
                                    trackerActions={trackerActions}
                                    runningActionId={runningActionId}
                                    onToggleActive={handleToggleActive}
                                    onTestRun={handleTestRun}
                                    onUnlink={handleUnlink}
                                    onEdit={(a) => setEditingAutomation(a)}
                                />
                            ))}
                        </div>
                    </>
                )}
            </SectionCard>

            {/* Create New Automation (locked to this tracker) */}
            <AutomationDrawer
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                defaultTrackerId={trackerId}
                lockTrackerSelection={true}
                onSuccess={() => {
                    refetch()
                    toast.success("New rule successfully created and attached to this tracker.")
                }}
            />

            {/* Edit Automation */}
            <AutomationDrawer
                isOpen={editingAutomation !== null}
                automation={editingAutomation}
                onClose={() => setEditingAutomation(null)}
                defaultTrackerId={trackerId}
                lockTrackerSelection={true}
                onSuccess={() => {
                    refetch()
                    toast.success("Automation changes saved successfully.")
                }}
            />

            {/* Link Existing Automations */}
            <LinkTrackersDrawer
                isOpen={isLinkModalOpen}
                onClose={() => setIsLinkModalOpen(false)}
                trackerId={trackerId}
                trackerName={trackerName}
                onSuccess={() => {
                    refetch()
                    toast.success("Updated automations connected to this tracker.")
                }}
            />
        </>
    )
}
