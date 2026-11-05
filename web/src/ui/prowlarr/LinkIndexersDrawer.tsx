import React, { useEffect, useState, useMemo } from "react"
import { Drawer } from "../../components/common/Drawer"
import { getAllIndexers } from "../../api/prowlarr"
import type { ProwlarrIndexer } from "../../types/prowlarr"

interface LinkIndexersDrawerProps {
    isOpen: boolean
    onClose: () => void
    alreadyLinkedIds: number[]
    onSave: (selectedIds: number[]) => Promise<void>
    trackerName?: string
    trackerUrl?: string
}

import { normalizeHost, hostsMatch } from "../../utils/trackerMatching"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { Button } from "../../components/ui/Button";
import { LinkIcon, SearchIcon, SpinnerIcon } from "../../components/ui/icons";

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
    onSave,
    trackerUrl,
}: LinkIndexersDrawerProps) {
    const [allIndexers, setAllIndexers] = useState<ProwlarrIndexer[]>([])
    const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set(alreadyLinkedIds))
    const [searchTerm, setSearchTerm] = useState("")
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [autoMatchMessage, setAutoMatchMessage] = useState<string | null>(null)


    useEffect(() => {
        let ignore = false

        getAllIndexers()
            .then((data) => {
                if (!ignore) {
                    setAllIndexers(data)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load Prowlarr indexers", err)
                    setError("Failed to load available indexers from Prowlarr. Please verify that Prowlarr is reachable.")
                }
            })
            .finally(() => {
                if (!ignore) {
                    setIsLoading(false)
                }
            })

        return () => {
            ignore = true
        }
    }, [])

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
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-950/30 flex flex-col gap-2.5 shrink-0">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                        {/* Search Input */}
                        <div className="relative flex-1">
                            <input
                                type="text"
                                placeholder="Search indexers by name or URL..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full px-3 py-1.5 pl-8 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                            />
                            <SearchIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        {/* Auto Link Button */}
                        <Button
                            size="sm"
                            onClick={handleAutoLink}
                            disabled={isLoading || allIndexers.length === 0}
                            title={trackerUrl ? `Auto-match against ${trackerUrl}` : "Auto-match tracker URL"}
                        >
                            <LinkIcon className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                            <span>Auto Link</span>
                        </Button>
                    </div>

                    {/* Quick selection links */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/50 dark:border-slate-800 text-[11px]">
                        <span className="text-slate-400 dark:text-slate-400">
                            Showing {filteredIndexers.length} of {allIndexers.length} indexers
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={selectAllFiltered}
                                disabled={filteredIndexers.length === 0}
                                className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 disabled:text-slate-400 px-1.5 py-0.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 transition cursor-pointer"
                            >
                                Select All
                            </button>
                            <span className="text-slate-300 dark:text-slate-700">|</span>
                            <button
                                type="button"
                                onClick={deselectAllFiltered}
                                disabled={filteredIndexers.length === 0}
                                className="font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:text-slate-400 px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                                Deselect All
                            </button>
                        </div>
                    </div>
                </div>

                {/* Auto Match Notification Banner */}
                {autoMatchMessage && (
                    <div className="px-4 py-2 bg-orange-50 dark:bg-orange-950/40 border-b border-orange-100 dark:border-orange-900/50 flex items-center justify-between text-xs text-orange-800 dark:text-orange-300 shrink-0">
                        <div className="flex items-center gap-1.5 truncate">
                            <IntegrationLogo name="prowlarr" size="xs" />
                            <span className="truncate">{autoMatchMessage}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setAutoMatchMessage(null)}
                            className="text-orange-500 hover:text-orange-700 dark:text-orange-400 font-bold ml-2 cursor-pointer"
                        >
                            ✕
                        </button>
                    </div>
                )}

                {/* Body Content (Dedicated Scrollable Container with overscroll containment) */}
                <div className="p-4 flex-1 overflow-y-auto overscroll-contain space-y-2 min-h-0">
                    {error && (
                        <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 mb-2">
                            <div className="flex-1 font-medium">{error}</div>
                        </div>
                    )}

                    {isLoading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400 dark:text-slate-400">
                            <SpinnerIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                            <span className="text-xs font-medium">Fetching indexers from Prowlarr...</span>
                        </div>
                    ) : filteredIndexers.length === 0 ? (
                        <div className="py-12 text-center text-slate-400 dark:text-slate-400 text-xs">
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
                                            ? "bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/60 text-slate-900 dark:text-slate-100 shadow-2xs"
                                            : "bg-white dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleSelect(idx.id)}
                                        className="mt-0.5 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-blue-600 focus:ring-blue-500 h-4 w-4 cursor-pointer"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <span className="font-bold text-xs truncate">
                                                    {idx.name || `Indexer #${idx.id}`}
                                                </span>
                                                {isMatched && (
                                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200/60 dark:border-orange-900/50 px-1.5 py-0.2 rounded-full shrink-0">
                                                        URL Match
                                                    </span>
                                                )}
                                            </div>
                                            <span
                                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                                    idx.enable
                                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                                }`}
                                            >
                                                {idx.enable ? "Enabled" : "Disabled"}
                                            </span>
                                        </div>

                                        {idx.indexerUrls && idx.indexerUrls.length > 0 && (
                                            <p className="text-[11px] text-slate-400 dark:text-slate-400 truncate mt-0.5">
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
                <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 shrink-0">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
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
