import { useState, useMemo } from "react"
import type { Automation } from "../types/automation"
import { useAutomations } from "../hooks/useAutomations"
import { AutomationRow } from "../ui/automations/AutomationRow"
import { AutomationDrawer } from "../ui/automations/AutomationDrawer"
import { useToast } from "../context/ToastContext"
import { CustomSelect } from "../components/common/CustomSelect"
import { TrackerSelect } from "../components/common/TrackerSelect"
import { trackerLabel } from "../utils/trackers"
import { RefreshButton } from "../components/common/RefreshButton"
import { useUrlState } from "../hooks/useUrlState"
import { intParam, oneOfParam, stringParam } from "../utils/viewState"
import { Button } from "../components/ui/Button"
import { PlusIcon, SearchIcon, TrashIcon } from "../components/ui/icons"
import { ConfirmIconButton } from "../components/common/ConfirmIconButton"
import { ErrorBanner } from "../components/ui/ErrorBanner"
import { Card } from "../components/ui/Card"
import { inputClass } from "../components/ui/formStyles"
import { PageHeader } from "../components/ui/PageHeader"
import { PageShell } from "../components/ui/PageShell"
import { StatCard } from "../components/ui/StatCard"
import { useNow } from "../hooks/useNow"
import { automationStats, recentFirings } from "../components/dashboard/automationFirings"

const STATUS_PARAM = oneOfParam(["all", "active", "paused"])
const TYPE_PARAM = oneOfParam(["all", "conditional", "repeating"])
const AUTOMATION_PARAM = intParam({ min: 1 })

export function Automations() {
    const {
        automations,
        trackers,
        isLoading,
        isRefreshing,
        error,
        refetch,
        removeAutomation,
    } = useAutomations()

    // Search and Filters
    // Search and filters live in the URL, like the Trackers and Targets lists.
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "")
    const [filterStatus, setFilterStatus] = useUrlState("status", STATUS_PARAM, "all")
    const [filterType, setFilterType] = useUrlState("type", TYPE_PARAM, "all")
    const [filterTrackerId, setFilterTrackerId] = useUrlState("tracker", stringParam, "all")

    // ?automation=<id> opens that automation's editor, so a link (e.g. from
    // the dashboard) opens it and Back closes it.
    const [editingId, setEditingId] = useUrlState("automation", AUTOMATION_PARAM, 0, { history: "push" })
    const editing = editingId ? automations.find((a) => a.id === editingId) ?? null : null
    // The last one opened, so the drawer keeps its title while it slides out.
    const [shownEditing, setShownEditing] = useState<Automation | null>(null)
    if (editing && editing !== shownEditing) setShownEditing(editing)
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)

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
        }).sort((a, b) => a.name.localeCompare(b.name))
    }, [automations, filterStatus, filterType, filterTrackerId, searchQuery, trackersMap])

    const isFiltered = Boolean(searchQuery) || filterStatus !== "all" || filterType !== "all" || filterTrackerId !== "all"

    const handleDelete = async (auto: Automation) => {
        const result = await removeAutomation(auto.id)
        if (!result.success) {
            addToast({ type: "error", title: "Delete Failed", message: result.message || `Couldn't delete "${auto.name}"` })
        }
    }

    // Ticks so cooldowns count down while the page is open.
    const now = useNow(60_000)
    const stats = useMemo(() => automationStats(automations, recentFirings(automations), now), [automations, now])
    const pausedCount = automations.length - stats.enabled
    const repeatingCount = automations.filter((a) => a.trigger?.operator === "TRUE").length

    return (
        <PageShell>
            <PageHeader
                back
                title="Automations"
                subtitle="Configure automated ratio triggers, notifications, and Prowlarr indexer actions"
                actions={
                    <>
                        <RefreshButton
                            what="automations"
                            busy={isRefreshing}
                            onClick={async () => {
                                try {
                                    await refetch(true)
                                } catch {
                                    addToast({
                                        type: "error",
                                        title: "Refresh Failed",
                                        message: "Failed to reload automations",
                                    })
                                }
                            }}
                        />
                        <Button
                            variant="primary"
                            icon={<PlusIcon />}
                            onClick={() => setIsCreateModalOpen(true)}
                        >
                            New Automation
                        </Button>
                    </>
                }
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard
                    label="Automations"
                    value={automations.length.toLocaleString()}
                    detail={pausedCount > 0 ? `${pausedCount} paused` : undefined}
                    title={filterStatus === "paused" ? "Show all automations" : "Show only paused automations"}
                    // Clickable while there's something to show, or to clear the filter.
                    onClick={pausedCount > 0 || filterStatus === "paused" ? () => setFilterStatus(filterStatus === "paused" ? "all" : "paused") : undefined}
                    isPressed={filterStatus === "paused"}
                />
                <StatCard label="Ran in last 24h" value={stats.firedLastDay.toLocaleString()} detail="automation and tracker pairs" />
                <StatCard
                    label="Cooling down"
                    value={stats.coolingDown.toLocaleString()}
                    detail="automation and tracker pairs"
                    tone={stats.coolingDown > 0 ? "warn" : "default"}
                />
                <StatCard label="Repeating" value={repeatingCount.toLocaleString()} detail="on a schedule" />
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
                        className={`${inputClass("md")} w-full pl-9 pr-8 font-semibold transition-colors`}
                    />
                    <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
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
                        onChange={(v) => setFilterStatus(v)}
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
                        onChange={(v) => setFilterType(v)}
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
                        onChange={(v) => setFilterTrackerId(v)}
                        prefix="Tracker:"
                        heading="Filter by tracker"
                        items={trackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
                        allOption={{ value: "all", label: "All" }}
                        highlighted={filterTrackerId !== "all"}
                        size="toolbar"
                        className="max-w-56"
                    />

                    {/* Reset button if any filter is active */}
                    {isFiltered && (
                        <Button
                            size="sm"
                            onClick={() => {
                                setSearchQuery("", { clear: ["status", "type", "tracker"] })
                            }}
                            title="Reset all filters"
                        >
                            Reset
                        </Button>
                    )}
                </div>
            </div>

            {error && (
                <ErrorBanner message={`Failed to load automations: ${error.message}`} onAction={() => refetch(true)} />
            )}

            {isLoading && automations.length === 0 ? (
                <div className="space-y-2.5">
                    {[1, 2, 3, 4].map((i) => (
                        <Card key={i} className="h-16 px-5 flex items-center justify-between gap-4 animate-pulse">
                            <div className="flex items-center gap-3">
                                <div className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800" />
                                <div className="space-y-1.5">
                                    <div className="h-3 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
                                    <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
                                </div>
                            </div>
                            <div className="hidden sm:flex gap-1.5">
                                <div className="h-5 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                                <div className="h-5 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                            </div>
                            <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                        </Card>
                    ))}
                </div>
            ) : filteredAutomations.length === 0 ? (
                /* Empty state */
                <Card className="p-12 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                        <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
                        </svg>
                    </div>
                    <div className="max-w-sm mx-auto space-y-1">
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {isFiltered
                                ? "No matching automations found"
                                : "No automations yet"}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {isFiltered
                                ? "Try adjusting your search terms or filters."
                                : "Create your first automation rule to monitor your tracker stats and automate actions."}
                        </p>
                    </div>
                    {!isFiltered && (
                        <Button
                            variant="primary"
                            icon={<PlusIcon />}
                            onClick={() => setIsCreateModalOpen(true)}
                        >
                            Create First Automation
                        </Button>
                    )}
                </Card>
            ) : (
                <div className="space-y-2.5">
                    {filteredAutomations.map((auto) => (
                        <AutomationRow
                            key={auto.id}
                            automation={auto}
                            trackersMap={trackersMap}
                            onOpen={(a) => setEditingId(a.id)}
                            trailing={
                                <ConfirmIconButton
                                    icon={<TrashIcon />}
                                    label={`Delete ${auto.name}`}
                                    confirmLabel={`Click to confirm deleting ${auto.name}`}
                                    onConfirm={() => handleDelete(auto)}
                                    quiet
                                    size="sm"
                                />
                            }
                        />
                    ))}
                </div>
            )}

            {/* Edit */}
            <AutomationDrawer
                isOpen={editing !== null}
                automation={shownEditing}
                onClose={() => setEditingId(0, { history: "replace" })}
                onSuccess={() => {
                    refetch()
                    addToast({ type: "success", title: "Automation Updated", message: "Changes saved." })
                }}
                onDeleted={() => refetch()}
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

        </PageShell>
    )
}
