import { useMemo, useState } from "react"
import type { Automation } from "../../types/automation"
import { useTrackerAutomations } from "../../hooks/useTrackerAutomations"
import { useToast } from "../../context/ToastContext"
import { AutomationRow } from "./AutomationRow"
import { AutomationDrawer } from "./AutomationDrawer"
import { LinkTrackersDrawer } from "./LinkTrackersDrawer"
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard"
import { Button } from "../../components/ui/Button"
import { LinkIcon, PlusIcon } from "../../components/ui/icons"
import { RefreshButton } from "../../components/common/RefreshButton"
import { ErrorBanner } from "../../components/ui/ErrorBanner"
import { ConfirmIconButton } from "../../components/common/ConfirmIconButton"

const AUTOMATION_ICON = (
    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
    </svg>
)

// A broken link: takes the automation off this tracker without deleting it.
const UNLINK_ICON = (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.181 8.68a4.503 4.503 0 0 1 1.903 6.405m-9.768-2.782L3.56 14.06a4.5 4.5 0 0 0 6.364 6.365l3.129-3.129m5.614-5.615 1.757-1.757a4.5 4.5 0 0 0-6.364-6.365l-4.5 4.5c-.258.26-.479.541-.661.84m1.903 6.405a4.495 4.495 0 0 1-1.242-.88 4.483 4.483 0 0 1-1.062-1.683m6.587 2.345 5.907 5.907m-5.907-5.907L8.898 8.898M2.991 2.99 8.898 8.9" />
    </svg>
)

interface TrackerAutomationsSectionProps {
    trackerSlug: string
    trackerName?: string
}

export function TrackerAutomationsSection({ trackerSlug, trackerName }: TrackerAutomationsSectionProps) {
    const {
        automations,
        isLoading,
        error,
        refetch,
        unlink,
    } = useTrackerAutomations(trackerSlug)
    const sorted = useMemo(() => [...automations].sort((a, b) => a.name.localeCompare(b.name)), [automations])
    const toast = useToast()

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false)
    const [editingAutomation, setEditingAutomation] = useState<Automation | null>(null)

    const handleUnlink = async (id: number) => {
        const auto = automations.find((a) => a.id === id)
        const name = auto?.name || `Automation #${id}`
        const result = await unlink(id)
        if (result.success) {
            toast.success(`Removed "${name}" from ${trackerName || "this tracker"}.`)
        } else {
            toast.error(result.message || "Could not unlink automation.")
        }
    }

    const newButton = (
        <Button variant="primary" onClick={() => setIsCreateModalOpen(true)}>
            <PlusIcon />
            <span>New Automation</span>
        </Button>
    )
    const linkButton = (
        <Button onClick={() => setIsLinkModalOpen(true)}>
            <LinkIcon />
            <span>Link Existing</span>
        </Button>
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
                            <RefreshButton onClick={refetch} busy={isLoading} what="automations" />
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
                            <ErrorBanner message={`Failed to refresh automations: ${error.message}`} onAction={refetch} />
                        )}

                        <div className="space-y-2.5">
                            {sorted.map((auto) => (
                                <AutomationRow
                                    key={auto.id}
                                    automation={auto}
                                    trackerSlug={trackerSlug}
                                    onOpen={(a) => setEditingAutomation(a)}
                                    trailing={
                                        <ConfirmIconButton
                                            icon={UNLINK_ICON}
                                            label={`Unlink ${auto.name} from ${trackerName || "this tracker"}`}
                                            confirmLabel={`Click to confirm unlinking ${auto.name}. The automation itself is kept.`}
                                            onConfirm={() => handleUnlink(auto.id)}
                                            quiet
                                            size="sm"
                                        />
                                    }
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
                defaultTrackerSlug={trackerSlug}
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
                defaultTrackerSlug={trackerSlug}
                lockTrackerSelection={true}
                onSuccess={() => {
                    refetch()
                    toast.success("Automation changes saved successfully.")
                }}
                onDeleted={() => refetch()}
            />

            {/* Link Existing Automations */}
            <LinkTrackersDrawer
                isOpen={isLinkModalOpen}
                onClose={() => setIsLinkModalOpen(false)}
                trackerSlug={trackerSlug}
                trackerName={trackerName}
                onSuccess={() => {
                    refetch()
                    toast.success("Updated automations connected to this tracker.")
                }}
            />
        </>
    )
}
