import { useState } from "react"
import { useTrackerProwlarr } from "../../hooks/useTrackerProwlarr"
import { useToast } from "../../context/ToastContext"
import { ProwlarrIndexerCard } from "./ProwlarrIndexerCard"
import { LinkIndexersDrawer } from "./LinkIndexersDrawer"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard"
import { ICON_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../../components/ui/buttonStyles"
import { PENCIL_ICON, PLUS_ICON, REFRESH_ICON } from "../../components/ui/sectionIcons"

interface TrackerProwlarrSectionProps {
    trackerId: number
    trackerName?: string
    trackerUrl?: string
}

export function TrackerProwlarrSection({ trackerId, trackerName, trackerUrl }: TrackerProwlarrSectionProps) {
    const {
        indexers,
        syncProfiles,
        syncProfilesMap,
        isLoading,
        error,
        runningActionId,
        toggleIndexerActive,
        changeSyncProfile,
        toggleAllIndexers,
        linkIndexers,
        unlinkIndexer,
        refetch,
    } = useTrackerProwlarr(trackerId)
    const toast = useToast()

    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false)

    const handleToggleActive = async (indexerId: number, currentEnable: boolean) => {
        const indexer = indexers.find((i) => i.id === indexerId)
        const name = indexer?.name || `Indexer #${indexerId}`
        const result = await toggleIndexerActive(indexerId, currentEnable)
        if (result.success) {
            toast.success(`Successfully updated ${name} in Prowlarr.`)
        } else {
            toast.error(result.message || "An error occurred while communicating with Prowlarr.")
        }
        return result
    }

    const handleChangeProfile = async (indexerId: number, newProfileId: number) => {
        const indexer = indexers.find((i) => i.id === indexerId)
        const profile = syncProfilesMap.get(newProfileId)
        const name = indexer?.name || `Indexer #${indexerId}`
        const result = await changeSyncProfile(indexerId, newProfileId)
        if (result.success) {
            toast.success(`Set ${name} to "${profile?.name || newProfileId}".`)
        } else {
            toast.error(result.message || "An error occurred while communicating with Prowlarr.")
        }
        return result
    }

    const handleToggleAll = async () => {
        const anyActive = indexers.some((i) => i.enable)
        const targetActive = !anyActive
        const result = await toggleAllIndexers(targetActive)
        if (result.success) {
            toast.success(`Updated all indexers for ${trackerName || "this tracker"}.`)
        } else {
            toast.error(result.message || "Failed to update indexers in Prowlarr.")
        }
        return result
    }

    const handleUnlink = async (indexerId: number) => {
        const indexer = indexers.find((i) => i.id === indexerId)
        const name = indexer?.name || `Indexer #${indexerId}`
        const result = await unlinkIndexer(indexerId)
        if (result.success) {
            toast.success(`Removed ${name} from this tracker.`)
        } else {
            toast.error(result.message || "Failed to unlink indexer.")
        }
        return result
    }

    const handleSaveLinks = async (selectedIds: number[]) => {
        const result = await linkIndexers(selectedIds)
        if (result.success) {
            toast.success(`Successfully linked ${selectedIds.length} indexer${selectedIds.length === 1 ? "" : "s"}.`)
        } else {
            toast.error(result.message || "Could not save indexer links.")
            throw new Error(result.message)
        }
    }

    const anyActive = indexers.some((i) => i.enable)
    const isToggleAllRunning = runningActionId === "tracker-active"
    const hasIndexers = indexers.length > 0

    return (
        <>
            <SectionCard
                title="Prowlarr"
                icon={<IntegrationLogo name="prowlarr" size="xs" />}
                badge={hasIndexers && <CountBadge count={indexers.length} noun="indexer" />}
                actions={
                    hasIndexers && (
                        <>
                            {/* Enable All is the main action only when everything is off */}
                            <button
                                type="button"
                                onClick={handleToggleAll}
                                disabled={runningActionId !== null}
                                className={anyActive ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
                            >
                                {isToggleAllRunning ? "Updating..." : anyActive ? "Disable All" : "Enable All"}
                            </button>
                            <button type="button" onClick={() => setIsLinkModalOpen(true)} className={SECONDARY_BUTTON_CLASS}>
                                {PENCIL_ICON}
                                <span>Manage Indexers</span>
                            </button>
                            <button type="button" onClick={refetch} title="Refresh Prowlarr indexers" className={ICON_BUTTON_CLASS}>
                                {REFRESH_ICON}
                            </button>
                        </>
                    )
                }
            >
                {isLoading && !hasIndexers ? (
                    <SectionSkeleton />
                ) : !hasIndexers ? (
                    <SectionEmpty
                        message="Link this tracker's Prowlarr indexers to see their sync profiles and RSS, and switch them on or off."
                        action={
                            <button type="button" onClick={() => setIsLinkModalOpen(true)} className={PRIMARY_BUTTON_CLASS}>
                                {PLUS_ICON}
                                <span>Link Indexers</span>
                            </button>
                        }
                    />
                ) : (
                    <>
                        {error && (
                            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
                                <span>Failed to refresh Prowlarr data: {error.message}</span>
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
                            {indexers.map((indexer) => (
                                <ProwlarrIndexerCard
                                    key={indexer.id}
                                    indexer={indexer}
                                    syncProfile={syncProfilesMap.get(indexer.appProfileId)}
                                    availableSyncProfiles={syncProfiles}
                                    runningActionId={runningActionId}
                                    onToggleActive={handleToggleActive}
                                    onChangeSyncProfile={handleChangeProfile}
                                    onUnlink={handleUnlink}
                                />
                            ))}
                        </div>
                    </>
                )}
            </SectionCard>

            <LinkIndexersDrawer
                isOpen={isLinkModalOpen}
                onClose={() => setIsLinkModalOpen(false)}
                alreadyLinkedIds={indexers.map((i) => i.id)}
                onSave={handleSaveLinks}
                trackerName={trackerName}
                trackerUrl={trackerUrl}
            />
        </>
    )
}
