import { useState, useEffect } from "react"
import { Drawer } from "../../components/common/Drawer"
import type { Automation } from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import { getTrackers } from "../../api/tracker"
import {
    getAutomations,
    replaceAutomationTrackers,
    linkTrackersToAutomation,
    unlinkTrackerFromAutomation,
} from "../../api/automation"

interface LinkTrackersDrawerProps {
    isOpen: boolean
    onClose: () => void
    onSuccess?: () => void
    /** Mode 1: Edit trackers linked to this automation */
    automation?: Automation | null
    /** Mode 2: Link existing automations to this tracker */
    trackerId?: number
    trackerName?: string
}

const LINK_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
    </svg>
)

// Two modes: choose the trackers an automation applies to (pass `automation`),
// or the automations watching a tracker (pass `trackerId`). The drawer stays
// mounted so it can slide out; the content only mounts while open.
export function LinkTrackersDrawer(props: LinkTrackersDrawerProps) {
    const { isOpen, onClose, automation, trackerId, trackerName } = props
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
                    : `Automations watching ${trackerName || `tracker #${trackerId}`}`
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
    trackerId,
}: LinkTrackersDrawerProps) {
    const [allTrackers, setAllTrackers] = useState<Tracker[]>([])
    const [allAutomations, setAllAutomations] = useState<Automation[]>([])
    const [selectedIds, setSelectedIds] = useState<Set<number>>(() => {
        if (automation) {
            return new Set(automation.trackers?.map((t) => t.tracker_id) || [])
        }
        return new Set()
    })
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [search, setSearch] = useState("")

    useEffect(() => {
        let ignore = false

        if (automation) {
            // Mode 1: Link trackers to automation
            getTrackers()
                .then((data) => {
                    if (!ignore) setAllTrackers(data)
                })
                .catch((err) => {
                    if (!ignore) setError("Failed to load trackers: " + err.message)
                })
                .finally(() => {
                    if (!ignore) setIsLoading(false)
                })
        } else if (trackerId != null) {
            // Mode 2: Link automations to tracker
            Promise.all([getAutomations(), getTrackers()])
                .then(([autos, trk]) => {
                    if (!ignore) {
                        setAllAutomations(autos)
                        setAllTrackers(trk)
                        const linked = autos
                            .filter((a) => a.trackers?.some((t) => t.tracker_id === trackerId))
                            .map((a) => a.id)
                        setSelectedIds(new Set(linked))
                    }
                })
                .catch((err) => {
                    if (!ignore) setError("Failed to load data: " + err.message)
                })
                .finally(() => {
                    if (!ignore) setIsLoading(false)
                })
        }

        return () => {
            ignore = true
        }
    }, [automation, trackerId])

    const toggleId = (id: number) => {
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

    const handleSave = async () => {
        setIsSaving(true)
        setError(null)
        try {
            if (automation) {
                // Mode 1
                await replaceAutomationTrackers(automation.id, Array.from(selectedIds))
            } else if (trackerId != null) {
                // Mode 2: Link newly selected automations, unlink deselected automations
                const initiallyLinked = new Set(
                    allAutomations
                        .filter((a) => a.trackers?.some((t) => t.tracker_id === trackerId))
                        .map((a) => a.id)
                )

                // Link newly checked
                for (const autoId of selectedIds) {
                    if (!initiallyLinked.has(autoId)) {
                        await linkTrackersToAutomation(autoId, [trackerId])
                    }
                }

                // Unlink unchecked
                for (const autoId of initiallyLinked) {
                    if (!selectedIds.has(autoId)) {
                        await unlinkTrackerFromAutomation(autoId, trackerId)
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
                <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-950/40">
                    <input
                        type="text"
                        placeholder="Filter..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>

                {/* List Body */}
                <div className="p-4 flex-1 overflow-y-auto space-y-2 min-h-0">
                    {error && (
                        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium mb-2">
                            {error}
                        </div>
                    )}

                    {isLoading ? (
                        <div className="py-12 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 gap-2">
                            <svg className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                            </svg>
                            <span className="text-xs">Loading options...</span>
                        </div>
                    ) : isModeTrackers ? (
                        allTrackers
                            .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
                            .map((tracker) => {
                                const isSelected = selectedIds.has(tracker.id)
                                return (
                                    <label
                                        key={tracker.id}
                                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                            isSelected
                                                ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-slate-900 dark:text-slate-100 shadow-2xs"
                                                : "bg-white dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleId(tracker.id)}
                                            className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 h-4 w-4"
                                        />
                                        <span className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 flex items-center justify-center text-xs font-bold">
                                            {tracker.definition?.abbr || tracker.name.charAt(0)}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                            <span className="font-bold text-xs block truncate">{tracker.name}</span>
                                            <span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate">{tracker.url}</span>
                                        </div>
                                    </label>
                                )
                            })
                    ) : (
                        allAutomations
                            .filter((a) => a.name.toLowerCase().includes(search.toLowerCase()))
                            .map((auto) => {
                                const isSelected = selectedIds.has(auto.id)
                                return (
                                    <label
                                        key={auto.id}
                                        className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                            isSelected
                                                ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-slate-900 dark:text-slate-100 shadow-2xs"
                                                : "bg-white dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleId(auto.id)}
                                            className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 h-4 w-4"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-xs truncate">{auto.name}</span>
                                                <span
                                                    className={`text-[10px] font-semibold px-2 py-0.2 rounded-full border ${
                                                        auto.is_enabled
                                                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60"
                                                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                                                    }`}
                                                >
                                                    {auto.is_enabled ? "Active" : "Paused"}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                                {auto.actions.length} action{auto.actions.length === 1 ? "" : "s"}
                                            </p>
                                        </div>
                                    </label>
                                )
                            })
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 shrink-0">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {selectedIds.size} selected
                    </span>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSaving}
                            className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/70 rounded-xl transition cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isSaving}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs transition cursor-pointer"
                        >
                            {isSaving ? "Saving..." : "Save Links"}
                        </button>
                    </div>
                </div>
        </>
    )
}
