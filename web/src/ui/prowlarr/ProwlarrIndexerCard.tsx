import { useState, useRef, useEffect } from "react"
import type { ProwlarrIndexer, ProwlarrSyncProfile } from "../../types/prowlarr"
import { CustomSelect } from "../../components/common/CustomSelect"
import { NumberStepper } from "../../components/common/NumberStepper"
import { Button } from "../../components/ui/Button"
import { ExternalLinkIcon, SpinnerIcon } from "../../components/ui/icons"
import { FOCUS_VISIBLE_RING } from "../../components/ui/formStyles"
import { useDelayedFlag } from "../../hooks/useDelayedFlag"

interface ProwlarrIndexerCardProps {
    indexer: ProwlarrIndexer
    syncProfile?: ProwlarrSyncProfile
    availableSyncProfiles: ProwlarrSyncProfile[]
    runningActionIds: ReadonlySet<string>
    onToggleActive: (indexerId: number, currentEnable: boolean) => Promise<{ success: boolean; message?: string }>
    onChangeSyncProfile: (indexerId: number, newProfileId: number) => Promise<{ success: boolean; message?: string }>
    onChangePriority: (indexerId: number, priority: number) => Promise<{ success: boolean; message?: string }>
    onUnlink: (indexerId: number) => Promise<{ success: boolean; message?: string }>
}

export function ProwlarrIndexerCard({
    indexer,
    syncProfile,
    availableSyncProfiles,
    runningActionIds,
    onToggleActive,
    onChangeSyncProfile,
    onChangePriority,
    onUnlink,
}: ProwlarrIndexerCardProps) {
    const [isConfirmingUnlink, setIsConfirmingUnlink] = useState(false)
    const unlinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    // A priority being edited but not saved yet; null when there's no edit.
    const [draftPriority, setDraftPriority] = useState<number | null>(null)

    useEffect(() => {
        return () => {
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        }
    }, [])

    const isToggleRunning = runningActionIds.has(`toggle-${indexer.id}`)
    const isUnlinkRunning = runningActionIds.has(`unlink-${indexer.id}`)
    // Changes that replace what the card shows: everything waits for them.
    // Edits to one field don't block the others.
    const isCardLocked = isUnlinkRunning || runningActionIds.has("tracker-active") || runningActionIds.has("link-indexers")
    // Spinners only for slow requests, so a quick save doesn't flash one.
    const showProfileSpinner = useDelayedFlag(runningActionIds.has(`profile-${indexer.id}`))
    const showPrioritySpinner = useDelayedFlag(runningActionIds.has(`priority-${indexer.id}`))

    const primaryUrl = indexer.indexerUrls && indexer.indexerUrls.length > 0 ? indexer.indexerUrls[0] : null

    const handleProfileChange = async (value: string) => {
        const newId = parseInt(value, 10)
        if (!Number.isNaN(newId) && newId !== indexer.appProfileId) {
            await onChangeSyncProfile(indexer.id, newId)
        }
    }

    const isPriorityEdited = draftPriority !== null && draftPriority !== indexer.priority

    const savePriority = () => {
        if (draftPriority === null) return
        // Clear the draft first: the card shows the new value straight away,
        // and Prowlarr's value again if the save fails.
        setDraftPriority(null)
        if (draftPriority !== indexer.priority) {
            void onChangePriority(indexer.id, draftPriority)
        }
    }

    const handleUnlinkClick = async () => {
        if (!isConfirmingUnlink) {
            setIsConfirmingUnlink(true)
            if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
            unlinkTimerRef.current = setTimeout(() => setIsConfirmingUnlink(false), 4000)
            return
        }
        if (unlinkTimerRef.current) clearTimeout(unlinkTimerRef.current)
        setIsConfirmingUnlink(false)
        await onUnlink(indexer.id)
    }

    const displayName = indexer.name || `Indexer #${indexer.id}`

    return (
        <div
            className={`w-full rounded-2xl p-4 sm:p-5 border transition-all shadow-2xs hover:shadow-xs ${
                indexer.enable
                    ? "bg-surface border-line hover:border-line-emphasis"
                    : "bg-well border-line opacity-90 hover:opacity-100 hover:bg-surface"
            }`}
        >
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 lg:gap-0">
                {/* 1. Identity & Status (All the way to the left) */}
                <div className="flex flex-col items-start text-left space-y-1 w-full lg:w-56 xl:w-64 shrink-0 min-w-0 lg:pr-4">
                    <h3 className="font-bold text-fg text-sm tracking-tight truncate max-w-full" title={displayName}>
                        {displayName}
                    </h3>
                    {primaryUrl && (
                        <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-accent-fg transition-colors truncate max-w-full"
                        >
                            <span className="truncate">{primaryUrl}</span>
                            <ExternalLinkIcon className="w-3 h-3 shrink-0" />
                        </a>
                    )}
                    <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-3xs font-semibold shrink-0 ${
                            indexer.enable
                                ? "bg-success-soft text-success-strong ring-1 ring-success-line"
                                : "bg-muted text-fg-muted ring-1 ring-line-strong"
                        }`}
                    >
                        <span
                            className={`w-1.5 h-1.5 rounded-full ${
                                indexer.enable ? "bg-success animate-pulse" : "bg-fg-subtle"
                            }`}
                        />
                        {indexer.enable ? "Active" : "Inactive"}
                    </span>
                </div>

                {/* Middle 3 sections (Equally Spread & Centered) */}
                <div className="w-full flex-1 grid grid-cols-1 sm:grid-cols-4 gap-4 sm:gap-0 items-center">
                    {/* 2. Sync Profile */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 lg:px-3 lg:border-l lg:border-line">
                        <span className="text-3xs font-bold text-fg-subtle uppercase tracking-wider block">
                            Sync Profile
                        </span>
                        <div className="relative inline-flex items-center">
                            <CustomSelect
                                value={String(indexer.appProfileId)}
                                onChange={handleProfileChange}
                                disabled={isCardLocked}
                                options={availableSyncProfiles.map((p) => ({ value: String(p.id), label: p.name }))}
                                size="xs"
                                aria-label="Change sync profile"
                            />
                            {showProfileSpinner && (
                                <div className="absolute -right-5 top-1/2 -translate-y-1/2">
                                    <SpinnerIcon className="w-3.5 h-3.5 text-accent-fg" />
                                </div>
                            )}
                        </div>
                        <span className="text-2xs text-fg-muted font-medium block">
                            {syncProfile?.minimumSeeders ?? 0} min seeders
                        </span>
                    </div>

                    {/* Priority */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 sm:border-l sm:border-line px-3">
                        <span className="text-3xs font-bold text-fg-subtle uppercase tracking-wider block">
                            Priority
                        </span>
                        <div
                            className="relative inline-flex items-center"
                            onKeyDown={(e) => {
                                if (e.key === "Enter") savePriority()
                                if (e.key === "Escape") {
                                    setDraftPriority(null)
                                    // The box keeps showing what was typed until it loses focus.
                                    if (e.target instanceof HTMLInputElement) e.target.blur()
                                }
                            }}
                        >
                            <NumberStepper
                                value={draftPriority ?? indexer.priority}
                                onChange={setDraftPriority}
                                disabled={isCardLocked}
                                aria-label="Change priority"
                            />
                            {showPrioritySpinner && (
                                <div className="absolute -right-5 top-1/2 -translate-y-1/2">
                                    <SpinnerIcon className="w-3.5 h-3.5 text-accent-fg" />
                                </div>
                            )}
                        </div>
                        {/* Save and Cancel take the hint's place, on one line, so the card doesn't shift. */}
                        {isPriorityEdited ? (
                            <span className="flex items-center gap-2 text-2xs font-semibold">
                                <button
                                    type="button"
                                    onClick={savePriority}
                                    className={`text-accent-fg hover:underline rounded cursor-pointer ${FOCUS_VISIBLE_RING}`}
                                >
                                    Save
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDraftPriority(null)}
                                    className={`text-fg-muted hover:text-fg hover:underline rounded cursor-pointer ${FOCUS_VISIBLE_RING}`}
                                >
                                    Cancel
                                </button>
                            </span>
                        ) : (
                            <span className="text-2xs text-fg-muted font-medium block">Lower is higher priority</span>
                        )}
                    </div>

                    {/* 3. RSS Feed */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 sm:border-l sm:border-line px-3">
                        <span className="text-3xs font-bold text-fg-subtle uppercase tracking-wider block">
                            RSS Feed
                        </span>
                        <div>
                            {syncProfile?.enableRss ? (
                                <span className="w-22 inline-flex items-center justify-center text-xs font-semibold text-success-strong bg-success-soft py-1 rounded-lg border border-success-line shadow-2xs">
                                    ✓ Enabled
                                </span>
                            ) : (
                                <span className="w-22 inline-flex items-center justify-center text-xs font-medium text-fg-muted bg-muted py-1 rounded-lg border border-line-strong">
                                    ✕ Disabled
                                </span>
                            )}
                        </div>
                    </div>

                    {/* 4. Search Modes */}
                    <div className="flex flex-col items-center justify-center text-center space-y-1.5 sm:border-l sm:border-line px-3">
                        <span className="text-3xs font-bold text-fg-subtle uppercase tracking-wider block">
                            Search Modes
                        </span>
                        <div className="flex flex-col items-center gap-1">
                            <span
                                className={`w-22 text-center justify-center inline-flex items-center text-2xs font-semibold py-0.5 rounded-lg border ${
                                    syncProfile?.enableAutomaticSearch
                                        ? "bg-success-soft text-success-strong border-success-line shadow-2xs"
                                        : "bg-muted text-fg-subtle border-line-strong"
                                }`}
                            >
                                {syncProfile?.enableAutomaticSearch ? "✓ Auto" : "✕ Auto"}
                            </span>
                            <span
                                className={`w-22 text-center justify-center inline-flex items-center text-2xs font-semibold py-0.5 rounded-lg border ${
                                    syncProfile?.enableInteractiveSearch
                                        ? "bg-success-soft text-success-strong border-success-line shadow-2xs"
                                        : "bg-muted text-fg-subtle border-line-strong"
                                }`}
                            >
                                {syncProfile?.enableInteractiveSearch ? "✓ Search" : "✕ Search"}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 5. Actions (All the way to the right) */}
                <div className="flex flex-col items-center sm:items-end w-full lg:w-32 xl:w-36 shrink-0 lg:border-l lg:border-line lg:pl-4">
                    <div className="flex flex-col items-center space-y-1.5">
                        <span className="text-3xs font-bold text-fg-subtle uppercase tracking-wider block">
                            Actions
                        </span>
                        <div className="flex flex-col items-center gap-1.5 w-full">
                            {/* Toggle Enable / Disable */}
                            <Button
                                variant={indexer.enable ? "secondary" : "primary"}
                                size="sm"
                                className="w-24"
                                busy={isToggleRunning}
                                onClick={() => onToggleActive(indexer.id, indexer.enable)}
                                disabled={isCardLocked}
                            >
                                {indexer.enable ? "Disable" : "Enable"}
                            </Button>

                            {/* Unlink Action */}
                            <Button
                                variant={isConfirmingUnlink ? "danger" : "secondary"}
                                size="sm"
                                className="w-24"
                                busy={isUnlinkRunning}
                                onClick={handleUnlinkClick}
                                disabled={isCardLocked && !isUnlinkRunning}
                                title="Unlink indexer from this tracker"
                            >
                                {isConfirmingUnlink ? "Confirm?" : "Unlink"}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
