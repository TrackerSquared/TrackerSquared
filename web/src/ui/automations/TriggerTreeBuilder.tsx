import { useState } from "react"
import type {
    Trigger,
    GroupTrigger,
    LeafTrigger,
    ChangeTrigger,
    MetricType,
    ComparisonOperator,
    LogicalOperator,
} from "../../types/automation"
import {
    isGroupTrigger,
    isChangeTrigger,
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
}

function GroupNode({
    group,
    onChange,
    onDelete,
    isRoot = false,
    depth = 0,
    isChangeContext = false,
}: GroupNodeProps) {
    const isNot = group.operator === "NOT"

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
            ? "border-l-4 border-l-blue-500 bg-blue-50/20 dark:bg-blue-950/20"
            : group.operator === "OR"
            ? "border-l-4 border-l-purple-500 bg-purple-50/20 dark:bg-purple-950/20"
            : "border-l-4 border-l-rose-500 bg-rose-50/20 dark:bg-rose-950/20"

    const displayTriggers = isNot ? [triggersList[0] || DEFAULT_LEAF] : triggersList

    return (
        <div className={`rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 ${borderStyle}`}>
            {/* Group Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Match:
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 shadow-2xs">
                        {(["AND", "OR", "NOT"] as LogicalOperator[]).map((op) => (
                            <button
                                key={op}
                                type="button"
                                onClick={() => handleOperatorChange(op)}
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                                    group.operator === op
                                        ? op === "AND"
                                            ? "bg-blue-600 text-white shadow-xs"
                                            : op === "OR"
                                            ? "bg-purple-600 text-white shadow-xs"
                                            : "bg-rose-600 text-white shadow-xs"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/60"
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
                        className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer self-start sm:self-center"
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
                            />
                        ) : isChangeTrigger(childTrigger) ? (
                            <ChangeNode
                                changeTrigger={childTrigger}
                                onChange={(u) => handleChildChange(index, u)}
                                onDelete={() => handleDeleteChild(index)}
                                depth={depth + 1}
                            />
                        ) : (
                            <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
                                <LeafNode
                                    leaf={childTrigger as LeafTrigger}
                                    onChange={(u) => handleChildChange(index, u)}
                                    onDelete={
                                        displayTriggers.length > 1
                                            ? () => handleDeleteChild(index)
                                            : undefined
                                    }
                                    isChangeContext={isChangeContext}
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-slate-800 hover:border-blue-200 dark:hover:border-blue-800/60 rounded-lg shadow-2xs transition cursor-pointer"
                    >
                        <span>+ Condition</span>
                    </button>
                    {depth < 2 && (
                        <button
                            type="button"
                            onClick={handleAddSubGroup}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 bg-white dark:bg-slate-900 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-slate-200 dark:border-slate-800 hover:border-purple-200 dark:hover:border-purple-800/60 rounded-lg shadow-2xs transition cursor-pointer"
                        >
                            <span>+ Sub-Group</span>
                        </button>
                    )}
                    {!isChangeContext && (
                        <button
                            type="button"
                            onClick={handleAddChangeTrigger}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-slate-800 hover:border-emerald-200 dark:hover:border-emerald-800/60 rounded-lg shadow-2xs transition cursor-pointer"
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
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 p-3.5 space-y-3 border-l-4 border-l-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20">
            {/* Change Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-100 dark:border-emerald-900/40">
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-2xs">
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">Δ</span>
                        <span>DELTA</span>
                    </span>

                    {/* Comparison Mode Settings (Option 1: Unified Dropdown) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Compare against:</span>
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
                                className="w-24 px-2.5 py-1 text-xs font-bold font-mono text-emerald-950 dark:text-emerald-200 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        )}
                    </div>
                </div>

                {!isRoot && onDelete && (
                    <button
                        type="button"
                        onClick={onDelete}
                        className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer self-start sm:self-center"
                        title="Remove delta"
                    >
                        ✕
                    </button>
                )}
            </div>

            {/* Inner Group (always AND, OR, or NOT group) */}
            <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Match:
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 shadow-2xs">
                        {(["AND", "OR", "NOT"] as LogicalOperator[]).map((op) => (
                            <button
                                key={op}
                                type="button"
                                onClick={() => handleOperatorChange(op)}
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                                    innerGroup.operator === op
                                        ? op === "AND"
                                            ? "bg-blue-600 text-white shadow-xs"
                                            : op === "OR"
                                            ? "bg-purple-600 text-white shadow-xs"
                                            : "bg-rose-600 text-white shadow-xs"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/60"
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
                                <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs">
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
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-lg shadow-2xs transition cursor-pointer"
                        >
                            <span>+ Condition</span>
                        </button>
                        {(depth ?? 0) < 2 && (
                            <button
                                type="button"
                                onClick={handleAddSubGroup}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 bg-white dark:bg-slate-900 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-slate-200 dark:border-slate-800 hover:border-purple-200 dark:hover:border-purple-800/60 rounded-lg shadow-2xs transition cursor-pointer"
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
}

function LeafNode({ leaf, onChange, onDelete, isChangeContext = false }: LeafNodeProps) {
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

    const handleMetricChange = (newMetric: MetricType) => {
        if (newMetric === "trigger_time") {
            const defaultDate = new Date(Date.now() + 3600 * 1000)
            const backendStr = toBackendDateTime(defaultDate)
            setDateTimeInput(toLocalDatetimeInput(defaultDate))
            onChange({
                ...leaf,
                metric: newMetric,
                operator: ">=",
                amount: backendStr,
            })
            return
        }

        let defAmount: number
        if (newMetric === "buffer") {
            defAmount = binaryUnitToBytes(50, "GiB")
            setUnit("GiB")
            setNumValue(50)
        } else if (newMetric === "bonus_points") {
            defAmount = 1000
            setNumValue(1000)
        } else if (newMetric === "tokens") {
            defAmount = 5
            setNumValue(5)
        } else {
            defAmount = 1.0
            setNumValue(1.0)
        }
        onChange({
            ...leaf,
            metric: newMetric,
            operator: "<",
            amount: defAmount,
        })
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
                <CustomSelect<MetricType>
                    value={leaf.metric}
                    onChange={handleMetricChange}
                    options={isChangeContext ? CHANGE_METRIC_OPTIONS : METRIC_OPTIONS}
                    aria-label="Metric"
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
                    <div className="flex flex-wrap items-center gap-1.5">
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
                            className="px-2.5 py-1 text-xs font-bold text-indigo-950 dark:text-indigo-200 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans cursor-pointer"
                        />
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => addQuickTime(3600 * 1000)}
                                className="px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md border border-indigo-200/80 dark:border-indigo-800/80 transition cursor-pointer shadow-2xs"
                                title="Add 1 hour"
                            >
                                +1h
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(6 * 3600 * 1000)}
                                className="px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md border border-indigo-200/80 dark:border-indigo-800/80 transition cursor-pointer shadow-2xs"
                                title="Add 6 hours"
                            >
                                +6h
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(24 * 3600 * 1000)}
                                className="px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md border border-indigo-200/80 dark:border-indigo-800/80 transition cursor-pointer shadow-2xs"
                                title="Add 1 day"
                            >
                                +1d
                            </button>
                            <button
                                type="button"
                                onClick={() => addQuickTime(7 * 24 * 3600 * 1000)}
                                className="px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md border border-indigo-200/80 dark:border-indigo-800/80 transition cursor-pointer shadow-2xs"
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
                            className="w-24 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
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
                    className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition self-end sm:self-center cursor-pointer"
                    title="Remove condition"
                >
                    ✕
                </button>
            )}
        </div>
    )
}
