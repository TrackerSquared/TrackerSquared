import { queryKeys } from "../../api/queryKeys"
import type { AutomationAction, ActionType } from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import type { ProwlarrIndexer, ProwlarrSyncProfile } from "../../types/prowlarr"
import { getAllIndexers, getSyncProfiles } from "../../api/prowlarr"
import { useQuery } from "../../hooks/useQuery"
import { useTrackerActions } from "../../hooks/useTrackerActions"
import { CustomSelect } from "../../components/common/CustomSelect"
import { TrackerSelect } from "../../components/common/TrackerSelect"
import { TrackerMultiSelect } from "../../components/common/TrackerMultiSelect"
import { MultiSelectList } from "../../components/common/MultiSelectList"
import { Button, IconButton } from "../../components/ui/Button"
import { PlusIcon, SpinnerIcon, XIcon } from "../../components/ui/icons"
import { TrackerAvatar } from "../../components/ui/TrackerAvatar"
import { inputClass } from "../../components/ui/formStyles"
import { prowlarrScope, splitIds, type ProwlarrScope } from "./automationSummary"

const NO_INDEXERS: ProwlarrIndexer[] = []
const NO_PROFILES: ProwlarrSyncProfile[] = []

// The label above each field, the same for every kind of action.
const FIELD_LABEL = "text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1"

const ACTIVE_OPTIONS = [
    { value: "false", label: "Disabled" },
    { value: "true", label: "Enabled" },
]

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
    // Only fill the Prowlarr pickers, so the builder still works without them.
    const { data: allIndexers = NO_INDEXERS } = useQuery<ProwlarrIndexer[]>(queryKeys.prowlarr.allIndexers(), () => getAllIndexers(), {
        staleTimeMs: 30_000,
    })
    const { data: syncProfiles = NO_PROFILES } = useQuery<ProwlarrSyncProfile[]>(queryKeys.prowlarr.syncProfiles(), () => getSyncProfiles())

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
                    <Button
                        size="sm"
                        icon={<PlusIcon />}
                        onClick={handleAddAction}
                    >
                        Add Action
                    </Button>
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
                    <Button
                        size="sm"
                        icon={<PlusIcon />}
                        onClick={handleAddAction}
                    >
                        Add Action
                    </Button>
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

                <IconButton
                    variant="danger-ghost"
                    size="sm"
                    icon={<XIcon />}
                    onClick={onDelete}
                    title="Remove action"
                    aria-label="Remove action"
                />
            </div>

            {/* Action Body based on type */}
            {action.action_type === "notification" && (
                <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                            <label className={FIELD_LABEL}>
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
                                className={`${inputClass("sm")} w-full`}
                            />
                        </div>
                        <div>
                            <label className={FIELD_LABEL}>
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
                        <label className={FIELD_LABEL}>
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
                            className={`${inputClass("sm")} w-full`}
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

function ProwlarrActionConfig({
    action,
    allIndexers,
    syncProfiles,
    availableTrackers,
    onChange,
}: ProwlarrActionConfigProps) {
    const currentScope = prowlarrScope(action)
    const payload = action.action_payload ?? {}

    const handleScopeChange = (newScope: ProwlarrScope) => {
        if (newScope === "triggering_tracker") {
            onChange({
                action_type: "prowlarr",
                action_target: "set_tracker_active",
                action_payload: { set_active: payload.set_active || "false" },
            })
        } else if (newScope === "specific_trackers") {
            onChange({
                action_type: "prowlarr",
                action_target: "set_tracker_active",
                action_payload: { tracker_id: "", tracker_ids: "", set_active: payload.set_active || "false" },
            })
        } else {
            onChange({
                action_type: "prowlarr",
                action_target: "set_indexer_active",
                action_payload: { tracker_prowlarr_id: "", indexer_ids: "", set_active: payload.set_active || "false" },
            })
        }
    }

    const setPayload = (changes: Record<string, string>) =>
        onChange({ ...action, action_payload: { ...payload, ...changes } })

    const selectedTrackers = "tracker_ids" in payload ? splitIds(payload.tracker_ids) : splitIds(payload.tracker_id)
    const selectedIndexers = "indexer_ids" in payload ? splitIds(payload.indexer_ids) : splitIds(payload.tracker_prowlarr_id)

    const activeSelect = (
        <div>
            <label className={FIELD_LABEL}>Set indexers to</label>
            <CustomSelect
                value={payload.set_active || "false"}
                onChange={(v) => setPayload({ set_active: v })}
                options={ACTIVE_OPTIONS}
                className="w-full"
                aria-label="Set indexers to"
            />
        </div>
    )

    return (
        <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                    <label className={FIELD_LABEL}>Applies to</label>
                    <CustomSelect<ProwlarrScope>
                        value={currentScope}
                        onChange={handleScopeChange}
                        options={[
                            { value: "triggering_tracker", label: "The tracker that triggered it" },
                            { value: "specific_trackers", label: "Specific trackers" },
                            { value: "specific_indexers", label: "Specific indexers" },
                        ]}
                        className="w-full"
                        aria-label="Applies to"
                    />
                </div>

                {currentScope === "specific_indexers" ? (
                    <div>
                        <label className={FIELD_LABEL}>Operation</label>
                        <CustomSelect
                            value={action.action_target}
                            onChange={(target) => {
                                const next: Record<string, string> = { ...payload }
                                if (target === "set_sync_profile") {
                                    next.sync_profile_id = String(syncProfiles[0]?.id || "1")
                                    delete next.set_active
                                } else {
                                    next.set_active = "false"
                                    delete next.sync_profile_id
                                }
                                onChange({ ...action, action_target: target, action_payload: next })
                            }}
                            options={[
                                { value: "set_indexer_active", label: "Enable or disable" },
                                { value: "set_sync_profile", label: "Set sync profile" },
                            ]}
                            className="w-full"
                            aria-label="Operation"
                        />
                    </div>
                ) : (
                    activeSelect
                )}
            </div>

            {currentScope === "triggering_tracker" && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enables or disables every Prowlarr indexer for the tracker that met the conditions.
                </p>
            )}

            {currentScope === "specific_trackers" && (
                <div>
                    <label className={FIELD_LABEL}>Trackers</label>
                    <TrackerMultiSelect
                        value={selectedTrackers.map((id) => parseInt(id, 10))}
                        onChange={(ids) => setPayload({ tracker_ids: ids.join(","), tracker_id: ids[0] != null ? String(ids[0]) : "" })}
                        trackers={availableTrackers}
                        emptyMessage="Add the trackers whose Prowlarr indexers this changes."
                        aria-label="Add a tracker"
                    />
                </div>
            )}

            {currentScope === "specific_indexers" && (
                <>
                    {action.action_target === "set_indexer_active" ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{activeSelect}</div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label className={FIELD_LABEL}>Sync profile</label>
                                <CustomSelect
                                    value={payload.sync_profile_id || ""}
                                    onChange={(v) => setPayload({ sync_profile_id: v })}
                                    options={syncProfiles.map((p) => ({ value: String(p.id), label: p.name }))}
                                    placeholder="Choose a profile"
                                    className="w-full"
                                    aria-label="Sync profile"
                                />
                            </div>
                        </div>
                    )}
                    <div>
                        <label className={FIELD_LABEL}>Indexers</label>
                        {allIndexers.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">No Prowlarr indexers found.</p>
                        ) : (
                            <MultiSelectList
                                value={selectedIndexers}
                                onChange={(ids) => setPayload({ indexer_ids: ids.join(","), tracker_prowlarr_id: ids[0] ?? "" })}
                                options={allIndexers.map((idx) => ({ value: String(idx.id), label: idx.name || `Indexer #${idx.id}` }))}
                                placeholder="Add an indexer"
                                allAddedLabel="All indexers added"
                                emptyMessage="Add the indexers this changes."
                                searchable={allIndexers.length > 6}
                                searchPlaceholder="Search indexers..."
                                aria-label="Add an indexer"
                            />
                        )}
                    </div>
                </>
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

    const fixedTracker = defaultTrackerId ? availableTrackers.find((t) => t.id === defaultTrackerId) : undefined

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
                <label className={FIELD_LABEL}>Tracker</label>
                {defaultTrackerId ? (
                    <div className={`${inputClass("sm")} w-full flex items-center gap-2`}>
                        <TrackerAvatar slug={fixedTracker?.slug} label={fixedTracker?.definition?.abbr} name={fixedTracker?.name} size="2xs" variant="blue" />
                        <span className="truncate">{fixedTracker?.name || `Tracker #${defaultTrackerId}`}</span>
                    </div>
                ) : (
                    <TrackerSelect
                        value={selectedTrackerIdNum}
                        onChange={(v) => handleTrackerChange(parseInt(v, 10))}
                        items={availableTrackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
                        searchable={availableTrackers.length > 6}
                        className="w-full"
                        aria-label="Tracker"
                    />
                )}
            </div>

            <div>
                <label className={FIELD_LABEL}>Action</label>
                {isLoadingActions ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-1.5">
                        <SpinnerIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Loading tracker actions...</span>
                    </div>
                ) : trackerError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400 py-1.5">{trackerError.message}</p>
                ) : trackerActions.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-1.5">This tracker has no tracker actions.</p>
                ) : (
                    <CustomSelect
                        value={action.action_target}
                        onChange={handleActionSelect}
                        placeholder="Select an action"
                        options={trackerActions.map((act) => ({ value: act.id, label: act.name }))}
                        className="w-full"
                        aria-label="Action"
                    />
                )}
            </div>
        </div>
    )
}
