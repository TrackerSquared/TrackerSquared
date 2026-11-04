import { useState, useMemo } from "react"
import type { Automation, CreateAutomationInput } from "../types/automation"
import { useAutomations } from "../hooks/useAutomations"
import { AutomationCard } from "../ui/automations/AutomationCard"
import { AutomationEditDrawer } from "../ui/automations/AutomationEditDrawer"
import { AutomationDrawer } from "../ui/automations/AutomationDrawer"
import { LinkTrackersDrawer } from "../ui/automations/LinkTrackersDrawer"
import {
    updateAutomation,
    replaceAutomationTrackers,
} from "../api/automation"
import { useToast } from "../context/ToastContext"
import { CustomSelect } from "../components/common/CustomSelect"
import { TrackerSelect } from "../components/common/TrackerSelect"
import { trackerLabel } from "../utils/trackers"

export function Automations() {
    const {
        automations,
        trackers,
        isLoading,
        isRefreshing,
        error,
        runningActionId,
        refetch,
        toggleEnabled,
        removeAutomation,
        runTest,
    } = useAutomations()

    // Search and Filters
    const [searchQuery, setSearchQuery] = useState("")
    const [filterStatus, setFilterStatus] = useState<"all" | "active" | "paused">("all")
    const [filterType, setFilterType] = useState<"all" | "conditional" | "repeating">("all")
    const [filterTrackerId, setFilterTrackerId] = useState<string>("all")

    // Drawer & Modal State
    const [selectedAutomation, setSelectedAutomation] = useState<Automation | null>(null)
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [linkingAutomation, setLinkingAutomation] = useState<Automation | null>(null)

    const toast = useToast()

    const trackersMap = useMemo(() => {
        const map = new Map<number, typeof trackers[0]>()
        for (const t of trackers) {
            map.set(t.id, t)
        }
        return map
    }, [trackers])

    const addToast = ({ type, title, message }: { type: "success" | "error"; title?: string; message: string }) => {
        const fullMsg = title ? `${title}: ${message}` : message;
        if (type === "success") toast.success(fullMsg);
        else toast.error(fullMsg);
    }

    const filteredAutomations = useMemo(() => {
        return automations.filter((auto) => {
            // Status filter
            if (filterStatus === "active" && !auto.is_enabled) return false
            if (filterStatus === "paused" && auto.is_enabled) return false

            // Type filter
            const isAutoRepeating = auto.trigger?.operator === "TRUE"
            if (filterType === "repeating" && !isAutoRepeating) return false
            if (filterType === "conditional" && isAutoRepeating) return false

            // Tracker filter
            if (filterTrackerId !== "all") {
                const targetId = parseInt(filterTrackerId, 10)
                const isLinked = auto.trackers?.some((t) => t.tracker_id === targetId)
                if (!isLinked) return false
            }

            // Search query (name or linked tracker name)
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase()
                const nameMatch = auto.name.toLowerCase().includes(q)
                const trackerMatch = auto.trackers?.some((t) => {
                    const trk = trackersMap.get(t.tracker_id)
                    return (
                        trk?.name.toLowerCase().includes(q) ||
                        (trk ? trackerLabel(trk).toLowerCase().includes(q) : false)
                    )
                })
                if (!nameMatch && !trackerMatch) return false
            }

            return true
        })
    }, [automations, filterStatus, filterType, filterTrackerId, searchQuery, trackersMap])

    const handleEditClick = (auto: Automation) => {
        setSelectedAutomation(auto)
    }

    const handleSaveInspector = async (data: CreateAutomationInput) => {
        if (!selectedAutomation) return
        await updateAutomation(selectedAutomation.id, {
            name: data.name,
            is_enabled: data.is_enabled,
            cooldown_seconds: data.cooldown_seconds,
            trigger: data.trigger,
            actions: data.actions,
        })
        if (data.tracker_ids) {
            await replaceAutomationTrackers(selectedAutomation.id, data.tracker_ids)
        }
        addToast({
            type: "success",
            title: "Automation Updated",
            message: `Successfully saved changes to "${data.name}".`,
        })
        await refetch()
        setSelectedAutomation(null)
    }

    const activeCount = automations.filter((a) => a.is_enabled).length
    const pausedCount = automations.length - activeCount
    const repeatingCount = automations.filter((a) => a.trigger?.operator === "TRUE").length

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                        Automations
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Configure automated ratio triggers, notifications, and Prowlarr indexer actions
                    </p>
                </div>

                {/* Header Action: Refresh & New Automation */}
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={async () => {
                            try {
                                await refetch(true)
                                addToast({
                                    type: "success",
                                    title: "Refreshed",
                                    message: "Automations reloaded from server",
                                })
                            } catch {
                                addToast({
                                    type: "error",
                                    title: "Refresh Failed",
                                    message: "Failed to reload automations",
                                })
                            }
                        }}
                        disabled={isRefreshing}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                        title="Force refresh automations from server"
                    >
                        <svg className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                        </svg>
                        <span>Refresh</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsCreateModalOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        <span>New Automation</span>
                    </button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                {/* Card 1: Total Automations */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Total Automations
                    </span>
                    <div className="text-2xl font-black text-slate-900 dark:text-slate-100">
                        {automations.length}
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {automations.length === 1 ? "1 rule configured" : `${automations.length} rules configured`}
                    </p>
                </div>

                {/* Card 2: Active Rules */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Active
                    </span>
                    <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                        {activeCount}
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        Running triggers
                    </p>
                </div>

                {/* Card 3: Paused Rules */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Paused
                    </span>
                    <div className="text-2xl font-black text-slate-900 dark:text-slate-100">
                        {pausedCount}
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        Temporarily disabled
                    </p>
                </div>

                {/* Card 4: Repeating / Scheduled */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Repeating
                    </span>
                    <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
                        {repeatingCount}
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        Scheduled intervals
                    </p>
                </div>
            </div>

            {/* Filter & Search Toolbar: Expanding Search + Compact Custom Dropdowns */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                {/* Search Input: Expands to fill available space */}
                <div className="relative flex-1 min-w-[200px]">
                    <input
                        type="text"
                        placeholder="Search automations or trackers..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs transition-colors"
                    />
                    <svg
                        className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="2"
                        stroke="currentColor"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                    </svg>
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                            ✕
                        </button>
                    )}
                </div>

                {/* Dropdowns Container: Takes minimum required space */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <CustomSelect
                        value={filterStatus}
                        onChange={setFilterStatus}
                        prefix="Status:"
                        heading="Filter by status"
                        options={[
                            { value: "all", label: "All" },
                            { value: "active", label: "Active" },
                            { value: "paused", label: "Paused" },
                        ]}
                        highlighted={filterStatus !== "all"}
                        size="toolbar"
                    />
                    <CustomSelect
                        value={filterType}
                        onChange={setFilterType}
                        prefix="Type:"
                        heading="Filter by rule type"
                        options={[
                            { value: "all", label: "All" },
                            { value: "conditional", label: "Conditional" },
                            { value: "repeating", label: "Repeating" },
                        ]}
                        highlighted={filterType !== "all"}
                        size="toolbar"
                    />
                    <TrackerSelect
                        value={filterTrackerId}
                        onChange={setFilterTrackerId}
                        prefix="Tracker:"
                        heading="Filter by tracker"
                        items={trackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
                        allOption={{ value: "all", label: "All" }}
                        highlighted={filterTrackerId !== "all"}
                        size="toolbar"
                        className="max-w-56"
                    />

                    {/* Reset button if any filter is active */}
                    {(searchQuery || filterStatus !== "all" || filterType !== "all" || filterTrackerId !== "all") && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery("")
                                setFilterStatus("all")
                                setFilterType("all")
                                setFilterTrackerId("all")
                            }}
                            className="px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer whitespace-nowrap"
                            title="Reset all filters"
                        >
                            Reset
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-3 shadow-2xs">
                    <span>Failed to load automations: {error.message}</span>
                    <button
                        type="button"
                        onClick={() => refetch(true)}
                        className="font-bold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Main Content Area: Hybrid A + C Layout */}
            {isLoading && automations.length === 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-56 bg-slate-100 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-800" />
                    ))}
                </div>
            ) : filteredAutomations.length === 0 ? (
                /* Empty state */
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center shadow-2xs max-w-md mx-auto space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto shadow-2xs">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
                        </svg>
                    </div>
                    <div className="space-y-1">
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {searchQuery || filterStatus !== "all" || filterType !== "all" || filterTrackerId !== "all"
                                ? "No matching automations found"
                                : "No automations yet"}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {searchQuery || filterStatus !== "all" || filterType !== "all" || filterTrackerId !== "all"
                                ? "Try adjusting your search terms or filters."
                                : "Create your first automation rule to monitor your tracker stats and automate actions."}
                        </p>
                    </div>
                    {!(searchQuery || filterStatus !== "all" || filterType !== "all" || filterTrackerId !== "all") && (
                        <button
                            type="button"
                            onClick={() => setIsCreateModalOpen(true)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition cursor-pointer"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                            </svg>
                            <span>Create First Automation</span>
                        </button>
                    )}
                </div>
            ) : (
                /* Flow-Centric Responsive Cards Grid */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {filteredAutomations.map((auto) => (
                        <AutomationCard
                            key={auto.id}
                            automation={auto}
                            trackersMap={trackersMap}
                            runningActionId={runningActionId}
                            onToggleEnabled={toggleEnabled}
                            onTestRun={runTest}
                            onDelete={removeAutomation}
                            onEdit={handleEditClick}
                            onOpenLinkModal={(a) => setLinkingAutomation(a)}
                            isSelected={selectedAutomation?.id === auto.id}
                        />
                    ))}
                </div>
            )}

            {/* Edit Automation Slide-Over Drawer */}
            <AutomationEditDrawer
                isOpen={Boolean(selectedAutomation)}
                automation={selectedAutomation}
                onClose={() => setSelectedAutomation(null)}
                onSave={handleSaveInspector}
            />

            {/* Create New Automation */}
            <AutomationDrawer
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                onSuccess={() => {
                    refetch()
                    addToast({
                        type: "success",
                        title: "Automation Created",
                        message: "New automation rule created successfully.",
                    })
                }}
            />

            {/* Link Trackers */}
            <LinkTrackersDrawer
                isOpen={linkingAutomation !== null}
                automation={linkingAutomation}
                onClose={() => setLinkingAutomation(null)}
                onSuccess={() => {
                    refetch()
                    addToast({
                        type: "success",
                        title: "Trackers Linked",
                        message: "Tracker links updated successfully.",
                    })
                }}
            />
        </div>
    )
}
