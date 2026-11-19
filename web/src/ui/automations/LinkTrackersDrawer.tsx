import { queries } from "../../api/queries"
import { useState, useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { Drawer } from "../../components/common/Drawer"
import type { Automation } from "../../types/automation"
import {
    replaceAutomationTrackers,
    linkTrackersToAutomation,
    unlinkTrackerFromAutomation,
} from "../../api/automation"
import { Button } from "../../components/ui/Button"
import { LinkIcon, SpinnerIcon } from "../../components/ui/icons"
import { Alert } from "../../components/ui/Alert"
import { inputClass } from "../../components/ui/formStyles"

interface LinkTrackersDrawerProps {
    isOpen: boolean
    onClose: () => void
    onSuccess?: () => void
    /** Mode 1: Edit trackers linked to this automation */
    automation?: Automation | null
    /** Mode 2: Link existing automations to this tracker */
    trackerSlug?: string
    trackerName?: string
}

const LINK_ICON = (
    <LinkIcon className="w-5 h-5" />
)

// Two modes: choose the trackers an automation applies to (pass `automation`),
// or the automations watching a tracker (pass `trackerSlug`). The drawer stays
// mounted so it can slide out; the content only mounts while open.
export function LinkTrackersDrawer(props: LinkTrackersDrawerProps) {
    const { isOpen, onClose, automation, trackerSlug, trackerName } = props
    const isModeTrackers = Boolean(automation)
    return (
        <Drawer
            isOpen={isOpen}
            onClose={onClose}
            width="lg"
            title={isModeTrackers ? "Link Trackers" : "Link Automations"}
            description={
                isModeTrackers
                    ? `Trackers that "${automation?.name}" applies to`
                    : `Automations watching ${trackerName || trackerSlug}`
            }
            icon={LINK_ICON}
        >
            {isOpen && <LinkTrackersContent {...props} />}
        </Drawer>
    )
}

function LinkTrackersContent({
    onClose,
    onSuccess,
    automation,
    trackerSlug,
}: LinkTrackersDrawerProps) {
    const trackersQuery = useQuery(queries.trackers.list())
    // Only needed when linking automations to a tracker.
    const automationsQuery = useQuery({ ...queries.automations.list(), enabled: !automation && trackerSlug != null })
    const allTrackers = useMemo(() => trackersQuery.data ?? [], [trackersQuery.data])
    const allAutomations = useMemo(() => automationsQuery.data ?? [], [automationsQuery.data])
    // Mode 1 picks trackers (by slug), mode 2 picks automations (by id).
    const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(
        () => new Set(automation?.trackers?.map((t) => t.tracker_slug) ?? [])
    )
    const [selectedAutomationIds, setSelectedAutomationIds] = useState<Set<number>>(() => new Set())
    const isLoading = trackersQuery.isLoading || automationsQuery.isLoading
    const [isSaving, setIsSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [search, setSearch] = useState("")

    const loadError = trackersQuery.error ?? automationsQuery.error
    const loadErrorMessage = loadError ? `Failed to load data: ${loadError.message}` : null

    // Linking automations to a tracker starts from the ones already linked,
    // once they're in.
    const [preselected, setPreselected] = useState(false)
    if (!preselected && !automation && trackerSlug != null && automationsQuery.data) {
        setPreselected(true)
        setSelectedAutomationIds(new Set(
            automationsQuery.data
                .filter((a) => a.trackers?.some((t) => t.tracker_slug === trackerSlug))
                .map((a) => a.id)
        ))
    }

    const toggle = <T,>(set: (update: (prev: Set<T>) => Set<T>) => void, value: T) => {
        set((prev) => {
            const next = new Set(prev)
            if (next.has(value)) {
                next.delete(value)
            } else {
                next.add(value)
            }
            return next
        })
    }

    const handleSave = async () => {
        setIsSaving(true)
        setError(null)
        try {
            if (automation) {
                // Mode 1
                await replaceAutomationTrackers(automation.id, Array.from(selectedSlugs))
            } else if (trackerSlug != null) {
                // Mode 2: Link newly selected automations, unlink deselected automations
                const initiallyLinked = new Set(
                    allAutomations
                        .filter((a) => a.trackers?.some((t) => t.tracker_slug === trackerSlug))
                        .map((a) => a.id)
                )

                // Link newly checked
                for (const autoId of selectedAutomationIds) {
                    if (!initiallyLinked.has(autoId)) {
                        await linkTrackersToAutomation(autoId, [trackerSlug])
                    }
                }

                // Unlink unchecked
                for (const autoId of initiallyLinked) {
                    if (!selectedAutomationIds.has(autoId)) {
                        await unlinkTrackerFromAutomation(autoId, trackerSlug)
                    }
                }
            }
            onSuccess?.()
            onClose()
        } catch (err) {
            console.error("Failed to save links", err)
            setError(err instanceof Error ? err.message : "Failed to update links.")
        } finally {
            setIsSaving(false)
        }
    }

    const isModeTrackers = Boolean(automation)

    return (
        <>

                {/* Filter */}
                <div className="p-3 border-b border-line-subtle bg-well">
                    <input
                        type="text"
                        placeholder="Filter..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className={`${inputClass("sm")} w-full`}
                    />
                </div>

                {/* List Body */}
                <div className="p-4 flex-1 overflow-y-auto space-y-2 min-h-0">
                    {loadErrorMessage && (
                        <Alert tone="error">{loadErrorMessage}</Alert>
                    )}
                    {error && (
                        <Alert tone="error">{error}</Alert>
                    )}

                    {isLoading ? (
                        <div className="py-12 flex flex-col items-center justify-center text-fg-subtle gap-2">
                            <SpinnerIcon className="w-5 h-5 text-accent-fg" />
                            <span className="text-xs">Loading options...</span>
                        </div>
                    ) : isModeTrackers ? (
                        allTrackers
                            .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
                            .map((tracker) => {
                                const isSelected = selectedSlugs.has(tracker.slug)
                                return (
                                    <label
                                        key={tracker.slug}
                                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                            isSelected
                                                ? "bg-accent-soft/70 border-accent-line text-fg shadow-2xs"
                                                : "bg-raised border-line-strong hover:bg-muted text-fg-secondary"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggle(setSelectedSlugs, tracker.slug)}
                                            className="rounded border-line-emphasis text-accent-fg focus:ring-focus h-4 w-4"
                                        />
                                        <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-strong flex items-center justify-center text-xs font-bold">
                                            {tracker.definition?.abbr || tracker.name.charAt(0)}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                            <span className="font-bold text-xs block truncate">{tracker.name}</span>
                                            <span className="text-2xs text-fg-subtle block truncate">{tracker.url}</span>
                                        </div>
                                    </label>
                                )
                            })
                    ) : (
                        allAutomations
                            .filter((a) => a.name.toLowerCase().includes(search.toLowerCase()))
                            .map((auto) => {
                                const isSelected = selectedAutomationIds.has(auto.id)
                                return (
                                    <label
                                        key={auto.id}
                                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                            isSelected
                                                ? "bg-accent-soft/70 border-accent-line text-fg shadow-2xs"
                                                : "bg-raised border-line-strong hover:bg-muted text-fg-secondary"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggle(setSelectedAutomationIds, auto.id)}
                                            className="rounded border-line-emphasis text-accent-fg focus:ring-focus h-4 w-4"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-xs truncate">{auto.name}</span>
                                                <span
                                                    className={`text-3xs font-semibold px-2 py-0.2 rounded-full border ${
                                                        auto.is_enabled
                                                            ? "bg-success-soft text-success-strong border-success-line"
                                                            : "bg-muted text-fg-muted border-line-strong"
                                                    }`}
                                                >
                                                    {auto.is_enabled ? "Active" : "Paused"}
                                                </span>
                                            </div>
                                            <p className="text-2xs text-fg-subtle truncate mt-0.5">
                                                {auto.actions.length} action{auto.actions.length === 1 ? "" : "s"}
                                            </p>
                                        </div>
                                    </label>
                                )
                            })
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-line-subtle bg-well shrink-0">
                    <span className="text-xs font-semibold text-fg-muted">
                        {automation ? selectedSlugs.size : selectedAutomationIds.size} selected
                    </span>

                    <div className="flex items-center gap-2">
                        <Button
                            onClick={onClose}
                            disabled={isSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            busy={isSaving}
                            onClick={handleSave}
                            disabled={isSaving}
                        >
                            Save Links
                        </Button>
                    </div>
                </div>
        </>
    )
}
