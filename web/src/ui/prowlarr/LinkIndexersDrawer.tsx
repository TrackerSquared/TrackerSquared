import { queries } from "../../api/queries";
import React, { useState, useMemo } from "react"
import { Drawer } from "../../components/common/Drawer"
import { useQuery } from "@tanstack/react-query"
import type { ProwlarrIndexer } from "../../types/prowlarr"

interface LinkIndexersDrawerProps {
    isOpen: boolean
    onClose: () => void
    alreadyLinkedIds: number[]
    // Linked IDs Prowlarr no longer has. They aren't in Prowlarr's list, so
    // they're shown separately and unlinked straight away.
    missingIds: number[]
    onUnlinkMissing: (indexerId: number) => Promise<{ success: boolean; message?: string }>
    onSave: (selectedIds: number[]) => Promise<void>
    trackerName?: string
    trackerUrl?: string
}

import { normalizeHost, hostsMatch } from "../../utils/trackerMatching"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { Button } from "../../components/ui/Button";
import { LinkIcon, SearchIcon, SpinnerIcon, WarningIcon } from "../../components/ui/icons";
import { Alert } from "../../components/ui/Alert";
import { PROWLARR_COLOR, toneStyle } from "../../utils/theme";
import { inputClass } from "../../components/ui/formStyles";

function matchesTrackerUrl(indexer: ProwlarrIndexer, trackerUrl?: string): boolean {
    if (!trackerUrl) return false
    const targetHost = normalizeHost(trackerUrl)
    if (!targetHost) return false

    if (indexer.indexerUrls && indexer.indexerUrls.length > 0) {
        for (const u of indexer.indexerUrls) {
            const indexerHost = normalizeHost(u)
            if (indexerHost && hostsMatch(indexerHost, targetHost)) {
                return true
            }
        }
    }

    const domainStem = targetHost.split(".")[0]
    if (domainStem && domainStem.length > 3) {
        const defName = (indexer.name || "").toLowerCase().replace(/[^a-z0-9]/g, "")
        const cleanStem = domainStem.toLowerCase().replace(/[^a-z0-9]/g, "")
        if (defName === cleanStem || defName.includes(cleanStem) || cleanStem.includes(defName)) {
            return true
        }
    }

    return false
}


// Pick which Prowlarr indexers belong to a tracker. The drawer stays mounted so
// it can slide out; the content only mounts while open, so it starts fresh.
export function LinkIndexersDrawer(props: LinkIndexersDrawerProps) {
    return (
        <Drawer
            isOpen={props.isOpen}
            onClose={props.onClose}
            width="lg"
            title="Link Prowlarr Indexers"
            description={props.trackerName ?? "Select the Prowlarr indexers for this tracker."}
            icon={<IntegrationLogo name="prowlarr" size="md" />}
            iconTile={false}
        >
            {props.isOpen && <LinkIndexersContent {...props} />}
        </Drawer>
    )
}

function LinkIndexersContent({
    onClose,
    alreadyLinkedIds,
    missingIds,
    onUnlinkMissing,
    onSave,
    trackerUrl,
}: LinkIndexersDrawerProps) {
    // Prowlarr's own list, which can change outside this app, so kept briefly.
    const indexersQuery = useQuery(queries.prowlarr.allIndexers())
    const allIndexers = useMemo(() => indexersQuery.data ?? [], [indexersQuery.data])
    const isLoading = indexersQuery.isLoading
    const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set(alreadyLinkedIds))
    const [searchTerm, setSearchTerm] = useState("")
    const [isSaving, setIsSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [autoMatchMessage, setAutoMatchMessage] = useState<string | null>(null)


    const matchedMap = useMemo(() => {
        const map = new Map<number, boolean>()
        if (!trackerUrl) return map
        for (const idx of allIndexers) {
            map.set(idx.id, matchesTrackerUrl(idx, trackerUrl))
        }
        return map
    }, [allIndexers, trackerUrl])

    const filteredIndexers = useMemo(() => {
        let list = allIndexers
        if (searchTerm.trim()) {
            const term = searchTerm.toLowerCase()
            list = list.filter((idx) => {
                const name = (idx.name || "").toLowerCase()
                const urls = (idx.indexerUrls || []).join(" ").toLowerCase()
                return name.includes(term) || urls.includes(term)
            })
        }

        if (!trackerUrl) return list

        return [...list].sort((a, b) => {
            const aMatched = matchedMap.get(a.id) ? 1 : 0
            const bMatched = matchedMap.get(b.id) ? 1 : 0
            return bMatched - aMatched
        })
    }, [allIndexers, searchTerm, trackerUrl, matchedMap])

    const toggleSelect = (id: number) => {
        setSelectedIds((prev) => {
            const next = new Set(prev)
            if (next.has(id)) {
                next.delete(id)
            } else {
                next.add(id)
            }
            return next
        })
    }

    const selectAllFiltered = () => {
        setSelectedIds((prev) => {
            const next = new Set(prev)
            for (const idx of filteredIndexers) {
                next.add(idx.id)
            }
            return next
        })
    }

    const deselectAllFiltered = () => {
        setSelectedIds((prev) => {
            const next = new Set(prev)
            for (const idx of filteredIndexers) {
                next.delete(idx.id)
            }
            return next
        })
    }

    const handleAutoLink = () => {
        if (!trackerUrl) {
            setAutoMatchMessage("No tracker URL configured to match against.")
            return
        }

        const matchedIndexers = allIndexers.filter((idx) => matchedMap.get(idx.id))

        if (matchedIndexers.length === 0) {
            setAutoMatchMessage(`No Prowlarr indexers matched tracker URL (${trackerUrl}).`)
            return
        }

        setSelectedIds((prev) => {
            const next = new Set(prev)
            for (const idx of matchedIndexers) {
                next.add(idx.id)
            }
            return next
        })

        const matchedNames = matchedIndexers.map((idx) => idx.name || `#${idx.id}`).join(", ")
        setAutoMatchMessage(
            `Matched ${matchedIndexers.length} indexer${matchedIndexers.length === 1 ? "" : "s"}: ${matchedNames}`
        )
    }

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsSaving(true)
        setError(null)

        try {
            await onSave(Array.from(selectedIds))
            onClose()
        } catch (err) {
            console.error("Failed to save linked indexers", err)
            setError(err instanceof Error ? err.message : "Failed to save indexers to tracker.")
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <>

                {/* Search & Actions Toolbar */}
                <div className="p-4 border-b border-line-subtle bg-well flex flex-col gap-2.5 shrink-0">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                        {/* Search Input */}
                        <div className="relative flex-1">
                            <input
                                type="text"
                                placeholder="Search indexers by name or URL..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className={`${inputClass("sm")} w-full pl-8`}
                            />
                            <SearchIcon className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        {/* Auto Link Button */}
                        <Button
                            size="sm"
                            onClick={handleAutoLink}
                            disabled={isLoading || allIndexers.length === 0}
                            title={trackerUrl ? `Auto-match against ${trackerUrl}` : "Auto-match tracker URL"}
                        >
                            <span className="flex text-tone-fg" style={toneStyle(PROWLARR_COLOR)}>
                                <LinkIcon className="w-3.5 h-3.5" />
                            </span>
                            <span>Auto Link</span>
                        </Button>
                    </div>

                    {/* Quick selection links */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-line text-2xs">
                        <span className="text-fg-muted">
                            Showing {filteredIndexers.length} of {allIndexers.length} indexers
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={selectAllFiltered}
                                disabled={filteredIndexers.length === 0}
                                className="font-semibold text-accent-fg hover:text-accent-strong disabled:text-fg-subtle px-1.5 py-0.5 rounded hover:bg-accent-soft transition cursor-pointer"
                            >
                                Select All
                            </button>
                            <span className="text-fg-faint">|</span>
                            <button
                                type="button"
                                onClick={deselectAllFiltered}
                                disabled={filteredIndexers.length === 0}
                                className="font-semibold text-fg-muted hover:text-fg-secondary disabled:text-fg-subtle px-1.5 py-0.5 rounded hover:bg-muted transition cursor-pointer"
                            >
                                Deselect All
                            </button>
                        </div>
                    </div>
                </div>

                {/* Auto Match Notification Banner */}
                {autoMatchMessage && (
                    <div className="px-4 py-2 bg-tone-soft border-b border-tone-line flex items-center justify-between text-xs text-tone-fg shrink-0" style={toneStyle(PROWLARR_COLOR)}>
                        <div className="flex items-center gap-1.5 truncate">
                            <IntegrationLogo name="prowlarr" size="xs" />
                            <span className="truncate">{autoMatchMessage}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setAutoMatchMessage(null)}
                            className="text-tone-fg/70 hover:text-tone-fg font-bold ml-2 cursor-pointer"
                        >
                            ✕
                        </button>
                    </div>
                )}

                {/* Body Content (Dedicated Scrollable Container with overscroll containment) */}
                <div className="p-4 flex-1 overflow-y-auto overscroll-contain space-y-2 min-h-0">
                    {indexersQuery.error && (
                        <Alert tone="error">Failed to load available indexers from Prowlarr. Please verify that Prowlarr is reachable.</Alert>
                    )}
                    {error && (
                        <Alert tone="error">{error}</Alert>
                    )}
                    {missingIds.length > 0 && (
                        <MissingIndexers ids={missingIds} onUnlink={onUnlinkMissing} disabled={isSaving} />
                    )}

                    {isLoading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3 text-fg-muted">
                            <SpinnerIcon className="w-6 h-6 text-accent-fg" />
                            <span className="text-xs font-medium">Fetching indexers from Prowlarr...</span>
                        </div>
                    ) : filteredIndexers.length === 0 ? (
                        <div className="py-12 text-center text-fg-muted text-xs">
                            {searchTerm ? "No indexers match your search filter." : "No indexers found in Prowlarr."}
                        </div>
                    ) : (
                        filteredIndexers.map((idx) => {
                            const isSelected = selectedIds.has(idx.id)
                            const isMatched = Boolean(matchedMap.get(idx.id))
                            return (
                                <label
                                    key={idx.id}
                                    className={`flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                        isSelected
                                            ? "bg-accent-soft/60 border-accent-line text-fg shadow-2xs"
                                            : "bg-raised border-line-strong hover:bg-muted text-fg-secondary"
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleSelect(idx.id)}
                                        className="mt-0.5 rounded border-line-emphasis bg-raised text-accent-fg focus:ring-focus h-4 w-4 cursor-pointer"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <span className="font-bold text-xs truncate">
                                                    {idx.name || `Indexer #${idx.id}`}
                                                </span>
                                                {isMatched && (
                                                    <span style={toneStyle(PROWLARR_COLOR)} className="inline-flex items-center gap-0.5 text-3xs font-semibold text-tone-fg bg-tone-soft border border-tone-line px-1.5 py-0.2 rounded-full shrink-0">
                                                        URL Match
                                                    </span>
                                                )}
                                            </div>
                                            <span
                                                className={`text-3xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                                    idx.enable
                                                        ? "bg-success-soft text-success-strong ring-1 ring-success-line"
                                                        : "bg-muted text-fg-muted"
                                                }`}
                                            >
                                                {idx.enable ? "Enabled" : "Disabled"}
                                            </span>
                                        </div>

                                        {idx.indexerUrls && idx.indexerUrls.length > 0 && (
                                            <p className="text-2xs text-fg-muted truncate mt-0.5">
                                                {idx.indexerUrls[0]}
                                            </p>
                                        )}
                                    </div>
                                </label>
                            )
                        })
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-line-subtle bg-well shrink-0">
                    <div className="text-xs font-semibold text-fg-muted">
                        <span>{selectedIds.size}</span> {selectedIds.size === 1 ? "indexer" : "indexers"} selected
                    </div>

                    <div className="flex items-center gap-2.5">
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
                            disabled={isSaving || isLoading}
                        >
                            Save Selected ({selectedIds.size})
                        </Button>
                    </div>
                </div>
        </>
    )
}

// Links to indexers Prowlarr no longer has, each with its own Unlink.
function MissingIndexers({ ids, onUnlink, disabled }: {
    ids: number[]
    onUnlink: (indexerId: number) => Promise<{ success: boolean; message?: string }>
    disabled: boolean
}) {
    const [unlinkingId, setUnlinkingId] = useState<number | null>(null)

    const handleUnlink = async (id: number) => {
        setUnlinkingId(id)
        try {
            await onUnlink(id)
        } finally {
            setUnlinkingId(null)
        }
    }

    return (
        <Alert
            tone="warning"
            icon={<WarningIcon />}
            title={ids.length === 1 ? "A linked indexer is missing from Prowlarr" : `${ids.length} linked indexers are missing from Prowlarr`}
        >
            <p className="text-xs">
                {ids.length === 1 ? "It was" : "They were"} probably deleted in Prowlarr. Unlink {ids.length === 1 ? "it" : "them"} to clear this warning.
            </p>
            <ul className="mt-2 space-y-1.5">
                {ids.map((id) => (
                    <li key={id} className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">Indexer #{id}</span>
                        <Button
                            size="sm"
                            variant="danger"
                            busy={unlinkingId === id}
                            disabled={disabled || (unlinkingId !== null && unlinkingId !== id)}
                            onClick={() => handleUnlink(id)}
                        >
                            Unlink
                        </Button>
                    </li>
                ))}
            </ul>
        </Alert>
    )
}
