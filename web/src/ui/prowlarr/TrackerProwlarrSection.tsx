import { useState } from "react"
import { useTrackerProwlarr } from "../../hooks/useTrackerProwlarr"
import { useToast } from "../../context/ToastContext"
import { ProwlarrIndexerCard } from "./ProwlarrIndexerCard"
import { LinkIndexersDrawer } from "./LinkIndexersDrawer"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../components/ui/SectionCard"
import { Button } from "../../components/ui/Button"
import { PencilIcon, PlusIcon, WarningIcon } from "../../components/ui/icons"
import { RefreshButton } from "../../components/common/RefreshButton"
import { ErrorBanner } from "../../components/ui/ErrorBanner"

interface TrackerProwlarrSectionProps {
    trackerSlug: string
    trackerName?: string
    trackerUrl?: string
}

export function TrackerProwlarrSection({ trackerSlug, trackerName, trackerUrl }: TrackerProwlarrSectionProps) {
    const {
        indexers,
        missingIds,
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
    } = useTrackerProwlarr(trackerSlug)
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
        const name = indexer?.name || `indexer #${indexerId}`
        const result = await unlinkIndexer(indexerId)
        if (result.success) {
            toast.success(`Removed ${name} from this tracker.`)
        } else {
            toast.error(result.message || "Failed to unlink indexer.")
        }
        return result
    }

    const handleSaveLinks = async (selectedIds: number[]) => {
        // Saving replaces every link, so the missing ones are kept unless
        // they've been unlinked.
        const result = await linkIndexers([...selectedIds, ...missingIds])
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
    const hasLinks = hasIndexers || missingIds.length > 0
    const missingLabel = `${missingIds.length} linked indexer${missingIds.length === 1 ? " no longer exists" : "s no longer exist"} in Prowlarr`

    return (
        <>
            <SectionCard
                title="Prowlarr"
                icon={<IntegrationLogo name="prowlarr" size="xs" />}
                badge={
                    hasLinks && (
                        <span className="inline-flex items-center gap-1.5">
                            {hasIndexers && <CountBadge count={indexers.length} noun="indexer" />}
                            {missingIds.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setIsLinkModalOpen(true)}
                                    title={`${missingLabel}. Open Manage Indexers to unlink.`}
                                    aria-label={missingLabel}
                                    className="inline-flex items-center gap-1 text-2xs font-semibold text-warning-strong bg-warning-soft ring-1 ring-warning-line px-1.5 py-0.5 rounded-full hover:ring-warning cursor-pointer"
                                >
                                    <WarningIcon className="w-3 h-3" />
                                    <span>{missingIds.length}</span>
                                </button>
                            )}
                        </span>
                    )
                }
                actions={
                    hasLinks && (
                        <>
                            {/* Enable All is the main action only when everything is off */}
                            {hasIndexers && (
                                <Button
                                    variant={anyActive ? "secondary" : "primary"}
                                    onClick={handleToggleAll}
                                    disabled={runningActionId !== null && !isToggleAllRunning}
                                    busy={isToggleAllRunning}
                                >
                                    {anyActive ? "Disable All" : "Enable All"}
                                </Button>
                            )}
                            <Button onClick={() => setIsLinkModalOpen(true)}>
                                <PencilIcon />
                                <span>Manage Indexers</span>
                            </Button>
                            <RefreshButton onClick={refetch} busy={isLoading} what="Prowlarr indexers" />
                        </>
                    )
                }
            >
                {isLoading && !hasLinks ? (
                    <SectionSkeleton />
                ) : !hasLinks ? (
                    <SectionEmpty
                        message="Link this tracker's Prowlarr indexers to see their sync profiles and RSS, and switch them on or off."
                        action={
                            <Button variant="primary" onClick={() => setIsLinkModalOpen(true)}>
                                <PlusIcon />
                                <span>Link Indexers</span>
                            </Button>
                        }
                    />
                ) : (
                    <>
                        {error && (
                            <ErrorBanner message={`Failed to refresh Prowlarr data: ${error.message}`} onAction={refetch} />
                        )}

                        {!hasIndexers && (
                            <p className="text-sm text-fg-muted">
                                {missingLabel}. Open Manage Indexers to unlink {missingIds.length === 1 ? "it" : "them"} or link others.
                            </p>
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
                missingIds={missingIds}
                onUnlinkMissing={handleUnlink}
                onSave={handleSaveLinks}
                trackerName={trackerName}
                trackerUrl={trackerUrl}
            />
        </>
    )
}
