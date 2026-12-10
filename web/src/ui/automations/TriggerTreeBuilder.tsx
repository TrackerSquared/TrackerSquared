import { useState } from "react"
import type {
    Trigger,
    GroupTrigger,
    LeafTrigger,
    ChangeTrigger,
    MetricType,
    ComparisonOperator,
    LogicalOperator,
    FreeleechTrigger,
    TrackerEventOperator,
    TriggerEventKind,
} from "../../types/automation"
import {
    isGroupTrigger,
    isChangeTrigger,
    isFreeleechTrigger,
    containsTrackerEventChange,
    DEFAULT_LEAF,
    DEFAULT_CHANGE_LEAF,
    DEFAULT_CHANGE_TRIGGER,
    PREVIOUS_SYNC_AMOUNT,
} from "../../types/automation"
import {
    bytesToBinaryUnit,
    binaryUnitToBytes,
    type BinaryUnit,
} from "../../utils/binaryUnits"
import {
    toBackendDateTime,
    toLocalDatetimeInput,
    parseUtcBackendDateTime,
} from "../../utils/format"
import { CustomSelect, type CustomSelectOption } from "../../components/common/CustomSelect"
import { inputClass } from "../../components/ui/formStyles"
import { toneStyle } from "../../utils/theme"
import { TRACKER_EVENT_KIND_SHORT, type TrackerEventKind } from "../../types/trackerEvents"

// OR groups and sub-groups get a colour of their own, apart from AND (the
// accent) and NOT (danger); time triggers get another.
const OR_COLOR = "var(--logic-or)"
const TIME_COLOR = "var(--trigger-time)"

// Metrics that can be compared directly, and the ones that can be watched for change.
const METRIC_OPTIONS: CustomSelectOption<MetricType>[] = [
    { value: "ratio", label: "Ratio" },
    { value: "buffer", label: "Buffer" },
    { value: "bonus_points", label: "Bonus Points" },
    { value: "tokens", label: "Tokens" },
    { value: "trigger_time", label: "Trigger Time" },
]

const CHANGE_METRIC_OPTIONS: CustomSelectOption<MetricType>[] = [
    { value: "tokens", label: "Tokens" },
    { value: "buffer", label: "Buffer" },
    { value: "bonus_points", label: "Bonus Points" },
    { value: "ratio", label: "Ratio" },
]

// Freeleech is picked like a metric, then narrowed down: a site or personal
// event (starting, ending or ongoing), or the user's freeleech being active
// (group perk or any running event).
type ConditionType = MetricType | "freeleech"
type FreeleechScope = "event" | "active"

const CONDITION_OPTIONS: CustomSelectOption<ConditionType>[] = [...METRIC_OPTIONS, { value: "freeleech", label: "Freeleech" }]

const SCOPE_OPTIONS: CustomSelectOption<FreeleechScope>[] = [
    { value: "event", label: "Event" },
    { value: "active", label: "Active" },
]

// Starts and ends can't sit under a NOT, as the server refuses them there.
function eventOptions(allowStartEnd: boolean): CustomSelectOption<TrackerEventOperator>[] {
    return [
        { value: "event_started", label: "Starts", disabled: !allowStartEnd },
        { value: "event_ended", label: "Ends", disabled: !allowStartEnd },
        { value: "event_active", label: "Ongoing" },
    ]
}

function defaultFreeleech(allowStartEnd: boolean): FreeleechTrigger {
    return { operator: allowStartEnd ? "event_started" : "event_active", kind: "any" }
}

// A fresh comparison for a metric, with a value that suits it.
function defaultLeafFor(metric: MetricType): LeafTrigger {
    switch (metric) {
        case "trigger_time":
            return { metric, operator: ">=", amount: toBackendDateTime(new Date(Date.now() + 3600 * 1000)) }
        case "buffer":
            return { metric, operator: "<", amount: binaryUnitToBytes(50, "GiB") }
        case "bonus_points":
            return { metric, operator: "<", amount: 1000 }
        case "tokens":
            return { metric, operator: "<", amount: 5 }
        default:
            return { metric, operator: "<", amount: 1.0 }
    }
}

const KIND_OPTIONS: CustomSelectOption<TriggerEventKind>[] = [
    { value: "any", label: "Any" },
    ...(Object.entries(TRACKER_EVENT_KIND_SHORT) as [TrackerEventKind, string][]).map(([value, label]) => ({ value, label })),
]

interface TriggerTreeBuilderProps {
    trigger: Trigger
    onChange: (newTrigger: Trigger) => void
}

export function TriggerTreeBuilder({ trigger, onChange }: TriggerTreeBuilderProps) {
    // Root is ALWAYS a GroupTrigger (AND, OR, or NOT)
    const rootGroup: GroupTrigger = isGroupTrigger(trigger) && trigger.operator !== "TRUE"
        ? trigger
        : {
              operator: "AND",
              triggers: trigger.operator === "TRUE" ? [{ ...DEFAULT_LEAF }] : [trigger],
          }

    return (
        <GroupNode
            group={rootGroup}
            onChange={onChange}
            isRoot={true}
        />
    )
}

// ----------------------------------------------------------------------
// Group Node
// ----------------------------------------------------------------------

interface GroupNodeProps {
    group: GroupTrigger
    onChange: (updated: Trigger) => void
    onDelete?: () => void
    isRoot?: boolean
    depth?: number
    isChangeContext?: boolean
    // Some group above this one is a NOT.
    insideNot?: boolean
}

function GroupNode({
    group,
    onChange,
    onDelete,
    isRoot = false,
    depth = 0,
    isChangeContext = false,
    insideNot = false,
}: GroupNodeProps) {
    const isNot = group.operator === "NOT"
    const childrenInsideNot = insideNot || isNot
    const cannotNegate = !isNot && containsTrackerEventChange(group)

    const defaultLeaf = isChangeContext ? { ...DEFAULT_CHANGE_LEAF } : { ...DEFAULT_LEAF }
    const triggersList = group.triggers && group.triggers.length > 0 ? group.triggers : [defaultLeaf]

    const handleOperatorChange = (op: LogicalOperator) => {
        if (op === "NOT") {
            // NOT takes exactly 1 child
            const firstChild = triggersList.length > 0 ? triggersList[0] : defaultLeaf
            onChange({
                operator: "NOT",
                triggers: [firstChild],
            })
        } else {
            onChange({
                ...group,
                operator: op,
                triggers: triggersList,
            })
        }
    }

    const handleChildChange = (index: number, updatedChild: Trigger) => {
        const next = [...triggersList]
        next[index] = updatedChild
        onChange({
            ...group,
            triggers: next,
        })
    }

    const handleAddCondition = () => {
        onChange({
            ...group,
            triggers: [...triggersList, defaultLeaf],
        })
    }

    const handleAddSubGroup = () => {
        onChange({
            ...group,
            triggers: [
                ...triggersList,
                {
                    operator: group.operator === "AND" ? "OR" : "AND",
                    triggers: [defaultLeaf],
                },
            ],
        })
    }

    const handleAddChangeTrigger = () => {
        onChange({
            ...group,
            triggers: [...triggersList, { ...DEFAULT_CHANGE_TRIGGER }],
        })
    }


    const handleDeleteChild = (index: number) => {
        if (isNot) {
            // NOT must always have exactly 1 child
            onChange({
                ...group,
                triggers: [defaultLeaf],
            })
            return
        }

        const next = triggersList.filter((_, i) => i !== index)
        onChange({
            ...group,
            triggers: next.length > 0 ? next : [defaultLeaf],
        })
    }

    const borderStyle =
        group.operator === "AND"
            ? "border-l-4 border-l-accent bg-accent-soft/20"
            : group.operator === "OR"
            ? "border-l-4 border-l-tone bg-tone-soft/20"
            : "border-l-4 border-l-danger bg-danger-soft/20"

    const displayTriggers = isNot ? [triggersList[0] || DEFAULT_LEAF] : triggersList

    return (
        <div className={`rounded-xl border border-line p-3.5 space-y-3 ${borderStyle}`} style={toneStyle(OR_COLOR)}>
            {/* Group Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-fg-muted uppercase tracking-wider">
                        Match:
                    </span>
                    <div className="inline-flex rounded-lg border border-line-strong bg-raised p-0.5 shadow-2xs">
                        {(["AND", "OR", "NOT"] as LogicalOperator[]).map((op) => (
                            <button
                                key={op}
                                type="button"
                                onClick={() => handleOperatorChange(op)}
                                disabled={op === "NOT" && cannotNegate}
                                title={op === "NOT" && cannotNegate ? "A freeleech start or end can't be negated" : undefined}
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                                    group.operator === op
                                        ? op === "AND"
                                            ? "bg-accent text-on-solid shadow-xs"
                                            : op === "OR"
                                            ? "bg-tone text-on-solid shadow-xs"
                                            : "bg-danger text-on-solid shadow-xs"
                                        : "text-fg-muted hover:text-fg hover:bg-muted"
                                }`}
                            >
                                {op}
                            </button>
                        ))}
                    </div>
                </div>

                {!isRoot && onDelete && (
                    <button
                        type="button"
                        onClick={onDelete}
                        className="text-fg-subtle hover:text-danger-fg p-1 rounded-md hover:bg-muted transition cursor-pointer self-start sm:self-center"
                        title="Remove group"
                    >
                        ✕
                    </button>
                )}
            </div>

            {/* Child triggers */}
            <div className="space-y-2.5">
                {displayTriggers.map((childTrigger, index) => (
                    <div key={index}>
                        {isGroupTrigger(childTrigger) ? (
                            <GroupNode
                                group={childTrigger}
                                onChange={(u) => handleChildChange(index, u)}
                                onDelete={() => handleDeleteChild(index)}
                                depth={depth + 1}
                                isChangeContext={isChangeContext}
                                insideNot={childrenInsideNot}
                            />
                        ) : isChangeTrigger(childTrigger) ? (
                            <ChangeNode
                                changeTrigger={childTrigger}
                                onChange={(u) => handleChildChange(index, u)}
                                onDelete={() => handleDeleteChild(index)}
                                depth={depth + 1}
                            />
                        ) : isFreeleechTrigger(childTrigger) ? (
                            <div className="p-3 bg-surface rounded-xl border border-line shadow-2xs">
                                <FreeleechNode
                                    trigger={childTrigger}
                                    onChange={(u) => handleChildChange(index, u)}
                                    onDelete={
                                        displayTriggers.length > 1
                                            ? () => handleDeleteChild(index)
                                            : undefined
                                    }
                                    allowStartEnd={!childrenInsideNot}
                                />
                            </div>
                        ) : (
                            <div className="p-3 bg-surface rounded-xl border border-line shadow-2xs">
                                <LeafNode
                                    leaf={childTrigger as LeafTrigger}
                                    onChange={(u) => handleChildChange(index, u)}
                                    onDelete={
                                        displayTriggers.length > 1
                                            ? () => handleDeleteChild(index)
                                            : undefined
                                    }
                                    isChangeContext={isChangeContext}
                                    allowStartEnd={!childrenInsideNot}
                                />
                            </div>
                        )}
                    </div>
                ))}
            </div>

            {/* Add Buttons (unless NOT has 1 child) */}
            {!isNot && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                        type="button"
                        onClick={handleAddCondition}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-accent-fg bg-surface hover:bg-accent-soft border border-line hover:border-accent-line rounded-lg shadow-2xs transition cursor-pointer"
                    >
                        <span>+ Condition</span>
                    </button>
                    {depth < 2 && (
                        <button
                            type="button"
                            onClick={handleAddSubGroup}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-tone-fg bg-surface hover:bg-tone-soft border border-line hover:border-tone-line rounded-lg shadow-2xs transition cursor-pointer"
                        >
                            <span>+ Sub-Group</span>
                        </button>
                    )}
                    {!isChangeContext && (
                        <button
                            type="button"
                            onClick={handleAddChangeTrigger}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-success-strong bg-surface hover:bg-success-soft border border-line hover:border-success-line rounded-lg shadow-2xs transition cursor-pointer"
                        >
                            <span>+ Delta</span>
                        </button>
                    )}
                </div>
            )}
        </div>
    )
}

// ----------------------------------------------------------------------
// Freeleech Node (tracker events and the group perk)
// ----------------------------------------------------------------------

interface FreeleechNodeProps {
    trigger: FreeleechTrigger
    onChange: (updated: Trigger) => void
    onDelete?: () => void
    allowStartEnd: boolean
}

function FreeleechNode({ trigger, onChange, onDelete, allowStartEnd }: FreeleechNodeProps) {
    const scope: FreeleechScope = trigger.operator === "has_freeleech" ? "active" : "event"

    const handleConditionChange = (value: ConditionType) => {
        if (value !== "freeleech") onChange(defaultLeafFor(value))
    }

    const handleScopeChange = (next: FreeleechScope) => {
        if (next === scope) return
        onChange(next === "active" ? { operator: "has_freeleech" } : defaultFreeleech(allowStartEnd))
    }

    return (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
                <CustomSelect<ConditionType>
                    value="freeleech"
                    onChange={handleConditionChange}
                    options={CONDITION_OPTIONS}
                    aria-label="Condition"
                />
                <CustomSelect<FreeleechScope>
                    value={scope}
                    onChange={handleScopeChange}
                    options={SCOPE_OPTIONS}
                    aria-label="Freeleech"
                />
                {trigger.operator !== "has_freeleech" && (
                    <>
                        <CustomSelect<TrackerEventOperator>
                            value={trigger.operator}
                            onChange={(operator) => onChange({ operator, kind: trigger.kind })}
                            options={eventOptions(allowStartEnd)}
                            aria-label="Event"
                        />
                        <CustomSelect<TriggerEventKind>
                            value={trigger.kind}
                            onChange={(kind) => onChange({ operator: trigger.operator, kind })}
                            options={KIND_OPTIONS}
                            prefix="Kind:"
                            aria-label="Freeleech kind"
                        />
                    </>
                )}
            </div>

            {onDelete && (
                <button
                    type="button"
                    onClick={onDelete}
                    className="text-fg-subtle hover:text-danger-fg p-1 rounded-md hover:bg-muted transition self-end sm:self-center cursor-pointer"
                    title="Remove condition"
                >
                    ✕
                </button>
            )}
        </div>
    )
}

// ----------------------------------------------------------------------
// Change Node (Delta checks)
// ----------------------------------------------------------------------

interface ChangeNodeProps {
    changeTrigger: ChangeTrigger
    onChange: (updated: Trigger) => void
    onDelete?: () => void
    isRoot?: boolean
    depth?: number
}

function ChangeNode({
    changeTrigger,
    onChange,
    onDelete,
    isRoot = false,
    depth = 0,
}: ChangeNodeProps) {
    const rawAmount = changeTrigger.amount?.trim() || ""
    const PRESET_TIMEFRAMES = [PREVIOUS_SYNC_AMOUNT, "1h", "6h", "24h", "7d", "30d"]
    const isCustomTimeframe = rawAmount !== "" && !PRESET_TIMEFRAMES.includes(rawAmount)
    const [isCustomInputActive, setIsCustomInputActive] = useState(isCustomTimeframe)
    const [customDuration, setCustomDuration] = useState(rawAmount || "12h")

    // The backend expects len(triggers) == 1, containing a GroupTrigger (AND, OR, or NOT)
    const rawChild = changeTrigger.triggers && changeTrigger.triggers.length > 0 ? changeTrigger.triggers[0] : null
    const innerGroup: GroupTrigger = rawChild && isGroupTrigger(rawChild)
        ? rawChild
        : {
              operator: "AND",
              triggers: rawChild ? [rawChild] : [{ ...DEFAULT_CHANGE_LEAF }],
          }

    const innerTriggers = innerGroup.triggers && innerGroup.triggers.length > 0 ? innerGroup.triggers : [{ ...DEFAULT_CHANGE_LEAF }]
    const isNot = innerGroup.operator === "NOT"
    const displayTriggers = isNot ? [innerTriggers[0]] : innerTriggers

    const handleSelectTimeframe = (val: string) => {
        if (val === "custom") {
            setIsCustomInputActive(true)
            const nextAmount = customDuration.trim() || "12h"
            onChange({
                ...changeTrigger,
                amount: nextAmount,
                triggers: [innerGroup],
            })
        } else {
            setIsCustomInputActive(false)
            onChange({
                ...changeTrigger,
                amount: val,
                triggers: [innerGroup],
            })
        }
    }

    const handleCustomDurationChange = (val: string) => {
        setCustomDuration(val)
        onChange({
            ...changeTrigger,
            amount: val.trim(),
            triggers: [innerGroup],
        })
    }

    const handleOperatorChange = (op: LogicalOperator) => {
        onChange({
            ...changeTrigger,
            triggers: [
                {
                    ...innerGroup,
                    operator: op,
                },
            ],
        })
    }

    const handleAddCondition = () => {
        onChange({
            ...changeTrigger,
            triggers: [
                {
                    ...innerGroup,
                    triggers: [...innerTriggers, { ...DEFAULT_CHANGE_LEAF, metric: "bonus_points", amount: 100 }],
                },
            ],
        })
    }

    const handleAddSubGroup = () => {
        onChange({
            ...changeTrigger,
            triggers: [
                {
                    ...innerGroup,
                    triggers: [
                        ...innerTriggers,
                        {
                            operator: innerGroup.operator === "AND" ? "OR" : "AND",
                            triggers: [{ ...DEFAULT_CHANGE_LEAF }],
                        },
                    ],
                },
            ],
        })
    }

    const handleChildChange = (index: number, updated: Trigger) => {
        const next = [...innerTriggers]
        next[index] = updated
        onChange({
            ...changeTrigger,
            triggers: [
                {
                    ...innerGroup,
                    triggers: next,
                },
            ],
        })
    }

    const handleDeleteChild = (index: number) => {
        if (isNot) {
            onChange({
                ...changeTrigger,
                triggers: [
                    {
                        ...innerGroup,
                        triggers: [{ ...DEFAULT_CHANGE_LEAF }],
                    },
                ],
            })
            return
        }
        const next = innerTriggers.filter((_, i) => i !== index)
        onChange({
            ...changeTrigger,
            triggers: [
                {
                    ...innerGroup,
                    triggers: next.length > 0 ? next : [{ ...DEFAULT_CHANGE_LEAF }],
                },
            ],
        })
    }

    return (
        <div className="rounded-xl border border-success-line p-3.5 space-y-3 border-l-4 border-l-success bg-success-soft/20" style={toneStyle(OR_COLOR)}>
            {/* Change Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-success-line">
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-2xs font-bold bg-success-soft text-success-strong border border-success-line shadow-2xs">
                        <span className="font-mono font-black text-success-strong">Δ</span>
                        <span>DELTA</span>
                    </span>

                    {/* Comparison Mode Settings (Option 1: Unified Dropdown) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-fg-muted font-medium">Compare against:</span>
                        <CustomSelect
                            value={isCustomInputActive ? "custom" : rawAmount}
                            onChange={handleSelectTimeframe}
                            options={[
                                { value: PREVIOUS_SYNC_AMOUNT, label: "Previous sync (Default)" },
                                { value: "1h", label: "Past 1 hour (1h)" },
                                { value: "6h", label: "Past 6 hours (6h)" },
                                { value: "24h", label: "Past 24 hours (24h)" },
                                { value: "7d", label: "Past 7 days (7d)" },
                                { value: "30d", label: "Past 30 days (30d)" },
                                { value: "custom", label: "Custom timeframe..." },
                            ]}
                            size="xs"
                            aria-label="Compare against"
                        />

                        {isCustomInputActive && (
                            <input
                                type="text"
                                placeholder="e.g. 12h, 2d"
                                value={customDuration}
                                onChange={(e) => handleCustomDurationChange(e.target.value)}
                                className="w-24 px-2.5 py-1 text-xs font-bold font-mono text-success-strong bg-raised border border-success-line rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        )}
                    </div>
                </div>

                {!isRoot && onDelete && (
                    <button
                        type="button"
                        onClick={onDelete}
                        className="text-fg-subtle hover:text-danger-fg p-1 rounded-md hover:bg-muted transition cursor-pointer self-start sm:self-center"
                        title="Remove delta"
                    >
                        ✕
                    </button>
                )}
            </div>

            {/* Inner Group (always AND, OR, or NOT group) */}
            <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-fg-muted uppercase tracking-wider">
                        Match:
                    </span>
                    <div className="inline-flex rounded-lg border border-line-strong bg-raised p-0.5 shadow-2xs">
                        {(["AND", "OR", "NOT"] as LogicalOperator[]).map((op) => (
                            <button
                                key={op}
                                type="button"
                                onClick={() => handleOperatorChange(op)}
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                                    innerGroup.operator === op
                                        ? op === "AND"
                                            ? "bg-accent text-on-solid shadow-xs"
                                            : op === "OR"
                                            ? "bg-tone text-on-solid shadow-xs"
                                            : "bg-danger text-on-solid shadow-xs"
                                        : "text-fg-muted hover:text-fg hover:bg-muted"
                                }`}
                            >
                                {op}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-2.5">
                    {displayTriggers.map((child, index) => (
                        <div key={index}>
                            {isGroupTrigger(child) ? (
                                <GroupNode
                                    group={child}
                                    onChange={(u) => handleChildChange(index, u)}
                                    onDelete={() => handleDeleteChild(index)}
                                    depth={(depth ?? 0) + 1}
                                    isChangeContext={true}
                                />
                            ) : !isChangeTrigger(child) ? (
                                <div className="p-3 bg-surface rounded-xl border border-line shadow-2xs">
                                    <LeafNode
                                        leaf={child as LeafTrigger}
                                        onChange={(u) => handleChildChange(index, u)}
                                        onDelete={displayTriggers.length > 1 ? () => handleDeleteChild(index) : undefined}
                                        isChangeContext={true}
                                    />
                                </div>
                            ) : null}
                        </div>
                    ))}
                </div>

                {!isNot && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={handleAddCondition}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-success-strong bg-surface hover:bg-success-soft border border-success-line rounded-lg shadow-2xs transition cursor-pointer"
                        >
                            <span>+ Condition</span>
                        </button>
                        {(depth ?? 0) < 2 && (
                            <button
                                type="button"
                                onClick={handleAddSubGroup}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-tone-fg bg-surface hover:bg-tone-soft border border-line hover:border-tone-line rounded-lg shadow-2xs transition cursor-pointer"
                            >
                                <span>+ Sub-Group</span>
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}

// ----------------------------------------------------------------------
// Leaf Condition Node
// ----------------------------------------------------------------------

interface LeafNodeProps {
    leaf: LeafTrigger
    onChange: (updated: Trigger) => void
    onDelete?: () => void
    isChangeContext?: boolean
    allowStartEnd?: boolean
}

function LeafNode({ leaf, onChange, onDelete, isChangeContext = false, allowStartEnd = false }: LeafNodeProps) {
    const isBuffer = leaf.metric === "buffer"
    const isTriggerTime = leaf.metric === "trigger_time"

    // If buffer, local binary unit
    const initialBinary = isBuffer && typeof leaf.amount === "number" ? bytesToBinaryUnit(leaf.amount) : { value: 50, unit: "GiB" as BinaryUnit }
    const [unit, setUnit] = useState<BinaryUnit>(initialBinary.unit)
    const [numValue, setNumValue] = useState<number>(() => {
        if (isBuffer) return initialBinary.value
        if (typeof leaf.amount === "number") return leaf.amount
        const parsed = parseFloat(String(leaf.amount))
        return isNaN(parsed) ? 1.0 : parsed
    })

    const [dateTimeInput, setDateTimeInput] = useState<string>(() => {
        if (isTriggerTime && leaf.amount) {
            return toLocalDatetimeInput(String(leaf.amount))
        }
        const defaultDate = new Date(Date.now() + 3600 * 1000)
        return toLocalDatetimeInput(defaultDate)
    })

    const handleConditionChange = (value: ConditionType) => {
        if (value === "freeleech") {
            onChange(defaultFreeleech(allowStartEnd))
            return
        }
        const next = defaultLeafFor(value)
        if (value === "trigger_time") {
            setDateTimeInput(toLocalDatetimeInput(String(next.amount)))
        } else if (value === "buffer") {
            setUnit("GiB")
            setNumValue(50)
        } else {
            setNumValue(Number(next.amount))
        }
        onChange(next)
    }

    const handleOperatorChange = (op: ComparisonOperator) => {
        onChange({
            ...leaf,
            operator: op,
        })
    }

    const handleValueChange = (valStr: string) => {
        const val = parseFloat(valStr) || 0
        setNumValue(val)
        if (isBuffer) {
            const bytes = binaryUnitToBytes(val, unit)
            onChange({ ...leaf, amount: bytes })
        } else {
            onChange({ ...leaf, amount: val })
        }
    }

    const handleUnitChange = (newUnit: BinaryUnit) => {
        setUnit(newUnit)
        const bytes = binaryUnitToBytes(numValue, newUnit)
        onChange({ ...leaf, amount: bytes })
    }

    const addQuickTime = (offsetMs: number) => {
        let baseMs = Date.now()
        if (dateTimeInput) {
            const match = dateTimeInput.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
            if (match) {
                const localDate = new Date(
                    parseInt(match[1], 10),
                    parseInt(match[2], 10) - 1,
                    parseInt(match[3], 10),
                    parseInt(match[4], 10),
                    parseInt(match[5], 10)
                )
                if (!isNaN(localDate.getTime())) {
                    baseMs = localDate.getTime()
                }
            }
        } else if (leaf.amount) {
            const d = parseUtcBackendDateTime(String(leaf.amount))
            if (!isNaN(d.getTime())) {
                baseMs = d.getTime()
            }
        }
        const nextDate = new Date(baseMs + offsetMs)
        const localStr = toLocalDatetimeInput(nextDate)
        const backendStr = toBackendDateTime(nextDate)
        setDateTimeInput(localStr)
        onChange({ ...leaf, amount: backendStr })
    }

    return (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
                {/* Metric Select */}
                <CustomSelect<ConditionType>
                    value={leaf.metric}
                    onChange={handleConditionChange}
                    options={isChangeContext ? CHANGE_METRIC_OPTIONS : CONDITION_OPTIONS}
                    aria-label="Condition"
                />

                {/* Operator Select (hidden for Trigger Time as backend only checks if trigger time is before now) */}
                {!isTriggerTime && (
                    isChangeContext ? (
                        <CustomSelect<ComparisonOperator>
                            value={leaf.operator}
                            onChange={handleOperatorChange}
                            options={[
                                { value: ">", label: "Increase of more than (>)" },
                                { value: ">=", label: "Increase of at least (≥)" },
                                { value: "<", label: "Decrease of more than (<)" },
                                { value: "<=", label: "Decrease of at least (≤)" },
                                { value: "==", label: "Exact change of (==)" },
                                { value: "!=", label: "Any change (!=)" },
                            ]}
                            aria-label="Change"
                        />
                    ) : (
                        <CustomSelect<ComparisonOperator>
                            value={leaf.operator}
                            onChange={handleOperatorChange}
                            options={[
                                { value: "<", label: "< Less than" },
                                { value: "<=", label: "≤ Less or equal" },
                                { value: ">", label: "> Greater than" },
                                { value: ">=", label: "≥ Greater or equal" },
                                { value: "==", label: "= Equal" },
                                { value: "!=", label: "≠ Not equal" },
                            ]}
                            aria-label="Comparison"
                        />
                    )
                )}

                {/* Amount / Value Input */}
                {isTriggerTime ? (
                    <div className="flex flex-wrap items-center gap-1.5" style={toneStyle(TIME_COLOR)}>
                        <input
                            type="datetime-local"
                            value={dateTimeInput}
                            onChange={(e) => {
                                const val = e.target.value
                                setDateTimeInput(val)
                                if (val) {
                                    onChange({ ...leaf, amount: toBackendDateTime(val) })
                                }
                            }}
                            className="px-2.5 py-1 text-xs font-bold text-tone-fg bg-raised border border-tone-line rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-focus font-sans cursor-pointer"
                        />
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => addQuickTime(3600 * 1000)}
                                className="px-2 py-0.5 text-3xs font-bold text-tone-fg bg-tone-soft hover:bg-tone-line rounded-md border border-tone-line transition cursor-pointer shadow-2xs"
                                title="Add 1 hour"
                            >
                                +1h
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(6 * 3600 * 1000)}
                                className="px-2 py-0.5 text-3xs font-bold text-tone-fg bg-tone-soft hover:bg-tone-line rounded-md border border-tone-line transition cursor-pointer shadow-2xs"
                                title="Add 6 hours"
                            >
                                +6h
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(24 * 3600 * 1000)}
                                className="px-2 py-0.5 text-3xs font-bold text-tone-fg bg-tone-soft hover:bg-tone-line rounded-md border border-tone-line transition cursor-pointer shadow-2xs"
                                title="Add 1 day"
                            >
                                +1d
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(7 * 24 * 3600 * 1000)}
                                className="px-2 py-0.5 text-3xs font-bold text-tone-fg bg-tone-soft hover:bg-tone-line rounded-md border border-tone-line transition cursor-pointer shadow-2xs"
                                title="Add 1 week"
                            >
                                +1w
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5">
                        <input
                            type="number"
                            step={leaf.metric === "ratio" ? "0.01" : leaf.metric === "buffer" ? "0.1" : "1"}
                            min={leaf.metric === "tokens" && !isChangeContext ? "0" : undefined}
                            value={numValue}
                            onChange={(e) => handleValueChange(e.target.value)}
                            placeholder="Value"
                            className={`${inputClass("sm")} w-24 font-bold font-mono`}
                        />

                        {/* Pure Binary Unit Selector if Buffer */}
                        {isBuffer && (
                            <CustomSelect<BinaryUnit>
                                value={unit}
                                onChange={handleUnitChange}
                                options={[
                                    { value: "MiB", label: "MiB" },
                                    { value: "GiB", label: "GiB" },
                                    { value: "TiB", label: "TiB" },
                                ]}
                                aria-label="Unit"
                            />
                        )}
                    </div>
                )}
            </div>

            {onDelete && (
                <button
                    type="button"
                    onClick={onDelete}
                    className="text-fg-subtle hover:text-danger-fg p-1 rounded-md hover:bg-muted transition self-end sm:self-center cursor-pointer"
                    title="Remove condition"
                >
                    ✕
                </button>
            )}
        </div>
    )
}
