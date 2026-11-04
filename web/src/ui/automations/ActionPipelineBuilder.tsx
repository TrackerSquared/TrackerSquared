import { useState, useEffect } from "react"
import type { AutomationAction, ActionType } from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import type { ProwlarrIndexer, ProwlarrSyncProfile } from "../../types/prowlarr"
import { getAllIndexers, getSyncProfiles } from "../../api/prowlarr"
import { useTrackerActions } from "../../hooks/useTrackerActions"
import { CustomSelect } from "../../components/common/CustomSelect"
import { TrackerSelect } from "../../components/common/TrackerSelect"

interface ActionPipelineBuilderProps {
    actions: AutomationAction[]
    onChange: (actions: AutomationAction[]) => void
    availableTrackers: Tracker[]
    defaultTrackerId?: number
    onTrackerActionSelectedTrackerChange?: (trackerId: number | null) => void
}

const DEFAULT_ACTION: AutomationAction = {
    action_type: "prowlarr",
    action_target: "set_tracker_active",
    action_payload: { set_active: "false" },
}

export function ActionPipelineBuilder({
    actions,
    onChange,
    availableTrackers,
    defaultTrackerId,
    onTrackerActionSelectedTrackerChange,
}: ActionPipelineBuilderProps) {
    const [allIndexers, setAllIndexers] = useState<ProwlarrIndexer[]>([])
    const [syncProfiles, setSyncProfiles] = useState<ProwlarrSyncProfile[]>([])

    useEffect(() => {
        let ignore = false
        Promise.all([
            getAllIndexers().catch(() => [] as ProwlarrIndexer[]),
            getSyncProfiles().catch(() => [] as ProwlarrSyncProfile[]),
        ]).then(([indexers, profiles]) => {
            if (!ignore) {
                setAllIndexers(indexers)
                setSyncProfiles(profiles)
            }
        })
        return () => {
            ignore = true
        }
    }, [])

    const handleAddAction = () => {
        onChange([...actions, { ...DEFAULT_ACTION }])
    }

    const handleUpdateAction = (index: number, updated: AutomationAction) => {
        const next = [...actions]
        next[index] = updated
        onChange(next)
    }

    const handleDeleteAction = (index: number) => {
        const next = actions.filter((_, i) => i !== index)
        onChange(next)
        // If no tracker actions left, notify parent
        const hasTrackerAction = next.some((a) => a.action_type === "tracker")
        if (!hasTrackerAction) {
            onTrackerActionSelectedTrackerChange?.(null)
        }
    }

    return (
        <div className="space-y-3">
            {actions.length === 0 ? (
                <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 border-dashed rounded-xl text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">No actions configured for this automation.</p>
                    <button
                        type="button"
                        onClick={handleAddAction}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:border-blue-200 dark:hover:border-blue-800/60 rounded-lg shadow-2xs transition cursor-pointer"
                    >
                        <span>+ Add Action</span>
                    </button>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {actions.map((act, index) => (
                        <ActionRow
                            key={index}
                            index={index}
                            action={act}
                            allIndexers={allIndexers}
                            syncProfiles={syncProfiles}
                            availableTrackers={availableTrackers}
                            defaultTrackerId={defaultTrackerId}
                            onChange={(u) => handleUpdateAction(index, u)}
                            onDelete={() => handleDeleteAction(index)}
                            onTrackerSelected={(tId) => onTrackerActionSelectedTrackerChange?.(tId)}
                        />
                    ))}
                </div>
            )}

            {/* Single Scalable + Add Action Button */}
            {actions.length > 0 && (
                <div className="pt-1">
                    <button
                        type="button"
                        onClick={handleAddAction}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200/80 dark:border-blue-800/80 rounded-xl shadow-2xs transition cursor-pointer"
                    >
                        <span className="text-sm leading-none font-black">+</span>
                        <span>Add Action</span>
                    </button>
                </div>
            )}
        </div>
    )
}

interface ActionRowProps {
    index: number
    action: AutomationAction
    allIndexers: ProwlarrIndexer[]
    syncProfiles: ProwlarrSyncProfile[]
    availableTrackers: Tracker[]
    defaultTrackerId?: number
    onChange: (updated: AutomationAction) => void
    onDelete: () => void
    onTrackerSelected: (trackerId: number) => void
}

function ActionRow({
    index,
    action,
    allIndexers,
    syncProfiles,
    availableTrackers,
    defaultTrackerId,
    onChange,
    onDelete,
    onTrackerSelected,
}: ActionRowProps) {
    const handleTypeChange = (newType: ActionType) => {
        if (newType === "notification") {
            onChange({
                action_type: "notification",
                action_target: "send",
                action_payload: {
                    type: "warning",
                    title: "Automation Warning",
                    message: "Warning: Tracker threshold triggered!",
                },
            })
        } else if (newType === "prowlarr") {
            // Default prowlarr action: based on triggering tracker (set active = false)
            onChange({
                action_type: "prowlarr",
                action_target: "set_tracker_active",
                action_payload: { set_active: "false" },
            })
        } else if (newType === "tracker") {
            const initialTrackerId = defaultTrackerId || (availableTrackers[0]?.id ?? 0)
            onChange({
                action_type: "tracker",
                action_target: "",
                action_payload: { tracker_id: String(initialTrackerId) },
            })
            if (initialTrackerId) {
                onTrackerSelected(initialTrackerId)
            }
        }
    }

    return (
        <div className="p-3.5 bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/90 dark:border-slate-800/90 rounded-xl space-y-3">
            {/* Header: Action Number, Type Dropdown, and Delete */}
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold">
                        {index + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Action Type:
                    </span>
                    <CustomSelect<ActionType>
                        value={action.action_type}
                        onChange={handleTypeChange}
                        options={[
                            { value: "prowlarr", label: "Prowlarr Control" },
                            { value: "notification", label: "Notification" },
                            { value: "tracker", label: "Tracker Action" },
                        ]}
                        size="xs"
                        aria-label="Action type"
                    />
                </div>

                <button
                    type="button"
                    onClick={onDelete}
                    className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    title="Remove action"
                >
                    ✕
                </button>
            </div>

            {/* Action Body based on type */}
            {action.action_type === "notification" && (
                <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                                Notification Title
                            </label>
                            <input
                                type="text"
                                value={action.action_payload?.title || ""}
                                onChange={(e) =>
                                    onChange({
                                        ...action,
                                        action_payload: { ...action.action_payload, title: e.target.value },
                                    })
                                }
                                placeholder="e.g. Ratio Warning"
                                className="w-full px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                                Severity / Type
                            </label>
                            <CustomSelect
                                value={action.action_payload?.type || "warning"}
                                onChange={(v) =>
                                    onChange({
                                        ...action,
                                        action_payload: { ...action.action_payload, type: v },
                                    })
                                }
                                options={[
                                    { value: "info", label: "Info" },
                                    { value: "warning", label: "Warning" },
                                    { value: "alert", label: "Alert" },
                                ]}
                                className="w-full"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                            Notification Message
                        </label>
                        <input
                            type="text"
                            value={action.action_payload?.message || ""}
                            onChange={(e) =>
                                onChange({
                                    ...action,
                                    action_payload: { ...action.action_payload, message: e.target.value },
                                })
                            }
                            placeholder="e.g. Warning: Ratio threshold reached on tracker!"
                            className="w-full px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                </div>
            )}

            {action.action_type === "prowlarr" && (
                <ProwlarrActionConfig
                    action={action}
                    allIndexers={allIndexers}
                    syncProfiles={syncProfiles}
                    availableTrackers={availableTrackers}
                    onChange={onChange}
                />
            )}

            {action.action_type === "tracker" && (
                <NativeTrackerActionConfig
                    action={action}
                    availableTrackers={availableTrackers}
                    defaultTrackerId={defaultTrackerId}
                    onChange={onChange}
                    onTrackerSelected={onTrackerSelected}
                />
            )}
        </div>
    )
}

// ----------------------------------------------------------------------
// Prowlarr Action Config Component
// ----------------------------------------------------------------------

interface ProwlarrActionConfigProps {
    action: AutomationAction
    allIndexers: ProwlarrIndexer[]
    syncProfiles: ProwlarrSyncProfile[]
    availableTrackers: Tracker[]
    onChange: (updated: AutomationAction) => void
}

type ProwlarrScope = "triggering_tracker" | "specific_trackers" | "specific_indexers"

function ProwlarrActionConfig({
    action,
    allIndexers,
    syncProfiles,
    availableTrackers,
    onChange,
}: ProwlarrActionConfigProps) {
    // Determine current scope based on action_target and payload
    const currentScope: ProwlarrScope = (() => {
        if (action.action_target === "set_indexer_active" || action.action_target === "set_sync_profile") {
            return "specific_indexers"
        }
        if (action.action_payload?.tracker_id || action.action_payload?.tracker_ids) {
            return "specific_trackers"
        }
        return "triggering_tracker"
    })()

    const handleScopeChange = (newScope: ProwlarrScope) => {
        if (newScope === "triggering_tracker") {
            onChange({
                action_type: "prowlarr",
                action_target: "set_tracker_active",
                action_payload: { set_active: "false" },
            })
        } else if (newScope === "specific_trackers") {
            const firstTrackerId = availableTrackers[0]?.id ? String(availableTrackers[0].id) : ""
            onChange({
                action_type: "prowlarr",
                action_target: "set_tracker_active",
                action_payload: {
                    tracker_id: firstTrackerId,
                    tracker_ids: firstTrackerId,
                    set_active: "false",
                },
            })
        } else if (newScope === "specific_indexers") {
            const firstIndexerId = allIndexers[0]?.id ? String(allIndexers[0].id) : ""
            onChange({
                action_type: "prowlarr",
                action_target: "set_indexer_active",
                action_payload: {
                    tracker_prowlarr_id: firstIndexerId,
                    indexer_ids: firstIndexerId,
                    set_active: "false",
                },
            })
        }
    }

    return (
        <div className="space-y-3 p-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl shadow-2xs">
            {/* 1. Scope Selector */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Target Scope:
                </span>
                <CustomSelect<ProwlarrScope>
                    value={currentScope}
                    onChange={handleScopeChange}
                    options={[
                        { value: "triggering_tracker", label: "Tracker that triggered the automation" },
                        { value: "specific_trackers", label: "Specific Trackers" },
                        { value: "specific_indexers", label: "Specific Indexers" },
                    ]}
                    size="xs"
                    aria-label="Target scope"
                />
            </div>

            {/* Scope 1: Triggering Tracker */}
            {currentScope === "triggering_tracker" && (
                <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Automatically pauses or enables all indexers connected to the tracker that met the automation trigger.
                    </p>
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Set active state to:</span>
                        <CustomSelect
                            value={action.action_payload?.set_active || "false"}
                            onChange={(v) =>
                                onChange({
                                    ...action,
                                    action_payload: { set_active: v },
                                })
                            }
                            options={[
                                { value: "false", label: "✕ Disabled" },
                                { value: "true", label: "✓ Enabled" },
                            ]}
                            size="xs"
                            aria-label="Active state"
                        />
                    </div>
                </div>
            )}

            {/* Scope 2: Specific Tracker(s) */}
            {currentScope === "specific_trackers" && (
                <div className="space-y-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Select one or more trackers whose Prowlarr indexers will be updated.
                    </p>

                    {/* Tracker Multi-Select */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-1 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-950/50">
                        {availableTrackers.map((t) => {
                            const selectedIdsStr = action.action_payload?.tracker_ids || action.action_payload?.tracker_id || ""
                            const selectedSet = new Set(selectedIdsStr.split(",").filter(Boolean))
                            const isChecked = selectedSet.has(String(t.id))

                            const handleCheck = () => {
                                if (isChecked) {
                                    selectedSet.delete(String(t.id))
                                } else {
                                    selectedSet.add(String(t.id))
                                }
                                const joined = Array.from(selectedSet).join(",")
                                onChange({
                                    ...action,
                                    action_payload: {
                                        ...action.action_payload,
                                        tracker_ids: joined,
                                        tracker_id: Array.from(selectedSet)[0] || "",
                                    },
                                })
                            }

                            return (
                                <label
                                    key={t.id}
                                    className={`flex items-center gap-2 p-1.5 rounded-md border text-xs cursor-pointer select-none transition ${
                                        isChecked
                                            ? "bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-300 font-bold"
                                            : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300"
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={handleCheck}
                                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                                    />
                                    <span className="truncate">{t.name}</span>
                                </label>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Set active state to:</span>
                        <CustomSelect
                            value={action.action_payload?.set_active || "false"}
                            onChange={(v) =>
                                onChange({
                                    ...action,
                                    action_payload: {
                                        ...action.action_payload,
                                        set_active: v,
                                    },
                                })
                            }
                            options={[
                                { value: "false", label: "✕ Disabled" },
                                { value: "true", label: "✓ Enabled" },
                            ]}
                            size="xs"
                            aria-label="Active state"
                        />
                    </div>
                </div>
            )}

            {/* Scope 3: Specific Indexers */}
            {currentScope === "specific_indexers" && (
                <div className="space-y-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Select one or more Prowlarr indexers and choose whether to toggle active state or update sync profile.
                    </p>

                    {/* Operation Type */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Operation:</span>
                        <CustomSelect
                            value={action.action_target}
                            onChange={(v) => {
                                const target = v
                                const payload: Record<string, string> = {
                                    ...action.action_payload,
                                    tracker_prowlarr_id: action.action_payload?.tracker_prowlarr_id || String(allIndexers[0]?.id || ""),
                                }
                                if (target === "set_sync_profile") {
                                    payload.sync_profile_id = String(syncProfiles[0]?.id || "1")
                                    delete payload.set_active
                                } else {
                                    payload.set_active = "false"
                                    delete payload.sync_profile_id
                                }
                                onChange({
                                    ...action,
                                    action_target: target,
                                    action_payload: payload,
                                })
                            }}
                            options={[
                                { value: "set_indexer_active", label: "Set Active / Inactive State" },
                                { value: "set_sync_profile", label: "Set Sync Profile" },
                            ]}
                            size="xs"
                            aria-label="Operation"
                        />
                    </div>

                    {/* Indexers Multi-Select */}
                    <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Select Indexers
                        </span>
                        {allIndexers.length === 0 ? (
                            <p className="text-xs text-slate-400 dark:text-slate-500 italic">No Prowlarr indexers found.</p>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-1 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-950/50">
                                {allIndexers.map((idx) => {
                                    const selectedIdsStr = action.action_payload?.indexer_ids || action.action_payload?.tracker_prowlarr_id || ""
                                    const selectedSet = new Set(selectedIdsStr.split(",").filter(Boolean))
                                    const isChecked = selectedSet.has(String(idx.id))

                                    const handleCheck = () => {
                                        if (isChecked) {
                                            selectedSet.delete(String(idx.id))
                                        } else {
                                            selectedSet.add(String(idx.id))
                                        }
                                        const joined = Array.from(selectedSet).join(",")
                                        onChange({
                                            ...action,
                                            action_payload: {
                                                ...action.action_payload,
                                                indexer_ids: joined,
                                                tracker_prowlarr_id: Array.from(selectedSet)[0] || "",
                                            },
                                        })
                                    }

                                    return (
                                        <label
                                            key={idx.id}
                                            className={`flex items-center gap-2 p-1.5 rounded-md border text-xs cursor-pointer select-none transition ${
                                                isChecked
                                                    ? "bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-300 font-bold"
                                                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300"
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={handleCheck}
                                                className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                                            />
                                            <span className="truncate">{idx.name || `Indexer #${idx.id}`}</span>
                                        </label>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* Setting Value */}
                    {action.action_target === "set_indexer_active" && (
                        <div className="flex items-center gap-2 pt-1">
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Set active state to:</span>
                            <CustomSelect
                                value={action.action_payload?.set_active || "false"}
                                onChange={(v) =>
                                    onChange({
                                        ...action,
                                        action_payload: {
                                            ...action.action_payload,
                                            set_active: v,
                                        },
                                    })
                                }
                                options={[
                                    { value: "false", label: "✕ Disabled" },
                                    { value: "true", label: "✓ Enabled" },
                                ]}
                                size="xs"
                                aria-label="Active state"
                            />
                        </div>
                    )}

                    {action.action_target === "set_sync_profile" && (
                        <div className="flex items-center gap-2 pt-1">
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Sync Profile:</span>
                            <CustomSelect
                                value={action.action_payload?.sync_profile_id || ""}
                                onChange={(v) =>
                                    onChange({
                                        ...action,
                                        action_payload: {
                                            ...action.action_payload,
                                            sync_profile_id: v,
                                        },
                                    })
                                }
                                options={syncProfiles.map((p) => ({ value: String(p.id), label: p.name }))}
                                placeholder="Choose a profile"
                                size="xs"
                                aria-label="Sync profile"
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

// ----------------------------------------------------------------------
// Native Tracker Action Config Component
// ----------------------------------------------------------------------

interface NativeTrackerActionConfigProps {
    action: AutomationAction
    availableTrackers: Tracker[]
    defaultTrackerId?: number
    onChange: (updated: AutomationAction) => void
    onTrackerSelected: (trackerId: number) => void
}

function NativeTrackerActionConfig({
    action,
    availableTrackers,
    defaultTrackerId,
    onChange,
    onTrackerSelected,
}: NativeTrackerActionConfigProps) {
    const selectedTrackerIdNum = parseInt(action.action_payload?.tracker_id || "", 10) || defaultTrackerId || availableTrackers[0]?.id || 0

    const { actions: trackerActions, isLoading: isLoadingActions, error: trackerError } = useTrackerActions(selectedTrackerIdNum)

    const handleTrackerChange = (newTrackerId: number) => {
        onTrackerSelected(newTrackerId)
        onChange({
            ...action,
            action_target: "",
            action_payload: {
                ...action.action_payload,
                tracker_id: String(newTrackerId),
                action_name: "",
            },
        })
    }

    const handleActionSelect = (actionId: string) => {
        const found = trackerActions.find((a) => a.id === actionId)
        onChange({
            ...action,
            action_target: actionId,
            action_payload: {
                ...action.action_payload,
                tracker_id: String(selectedTrackerIdNum),
                action_name: found?.name || actionId,
            },
        })
    }

    return (
        <div className="space-y-3 p-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl shadow-2xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Tracker:
                </span>
                {defaultTrackerId ? (
                    <span className="px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        {availableTrackers.find((t) => t.id === defaultTrackerId)?.name || `Tracker #${defaultTrackerId}`}
                    </span>
                ) : (
                    <TrackerSelect
                        value={selectedTrackerIdNum}
                        onChange={(v) => handleTrackerChange(parseInt(v, 10))}
                        items={availableTrackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
                        size="xs"
                        aria-label="Tracker"
                    />
                )}
            </div>

            <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    Available Action
                </label>

                {isLoadingActions ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-1">
                        <svg className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        <span>Loading tracker actions...</span>
                    </div>
                ) : trackerError || trackerActions.length === 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2 rounded-lg border border-amber-200 dark:border-amber-800/60">
                        {trackerError ? trackerError.message : "This tracker definition does not have any custom actions defined."}
                    </p>
                ) : (
                    <CustomSelect
                        value={action.action_target}
                        onChange={handleActionSelect}
                        placeholder="Select an action"
                        options={trackerActions.map((act) => ({ value: act.id, label: act.name }))}
                        className="w-full"
                    />
                )}
            </div>
        </div>
    )
}
