import React, { useState, useEffect } from "react"
import type {
    Automation,
    Trigger,
    AutomationAction,
    CreateAutomationInput,
} from "../../types/automation"
import {
    isGroupTrigger,
    isChangeTrigger,
    hasTimerTrigger,
    isRepeatingTrigger,
    DEFAULT_LEAF,
} from "../../types/automation"
import type { Tracker } from "../../types/tracker"
import { TriggerTreeBuilder } from "./TriggerTreeBuilder"
import { ActionPipelineBuilder } from "./ActionPipelineBuilder"
import { CustomSelect } from "../../components/common/CustomSelect"
import { getTrackers } from "../../api/tracker"
import { useSettings } from "../../context/SettingsContext"
import { formatTimestamp } from "../../utils/format"
import { trackerLabel } from "../../utils/trackers"

interface AutomationEditorProps {
    automation?: Automation | null
    defaultTrackerId?: number
    lockTrackerSelection?: boolean
    onSave: (data: CreateAutomationInput) => Promise<void>
    onCancel?: () => void
    title?: string
    subtitle?: string
}

type FrequencyUnit = "minutes" | "hours" | "days" | "seconds"

const COOLDOWN_PRESETS = [
    { label: "5m", seconds: 300 },
    { label: "15m", seconds: 900 },
    { label: "1h", seconds: 3600 },
    { label: "6h", seconds: 21600 },
    { label: "24h", seconds: 86400 },
]

const FREQUENCY_PRESETS = [
    { label: "5m", seconds: 300 },
    { label: "15m", seconds: 900 },
    { label: "30m", seconds: 1800 },
    { label: "1h", seconds: 3600 },
    { label: "6h", seconds: 21600 },
    { label: "12h", seconds: 43200 },
    { label: "24h", seconds: 86400 },
    { label: "7d", seconds: 604800 },
]

function normalizeTriggerForBackend(tr: Trigger): Trigger {
    if (isChangeTrigger(tr)) {
        const rawChild = tr.triggers && tr.triggers.length > 0 ? tr.triggers[0] : null
        const childGroup: Trigger = rawChild && isGroupTrigger(rawChild)
            ? {
                  operator: rawChild.operator,
                  triggers: (rawChild.triggers || []).map(normalizeTriggerForBackend),
              }
            : {
                  operator: "AND",
                  triggers: rawChild ? [normalizeTriggerForBackend(rawChild)] : [],
              }
        return {
            operator: "change",
            amount: tr.amount || "",
            triggers: [childGroup],
        }
    }
    if (isGroupTrigger(tr)) {
        return {
            operator: tr.operator,
            triggers: (tr.triggers || []).map(normalizeTriggerForBackend),
        }
    }
    return {
        operator: tr.operator,
        metric: tr.metric,
        amount: String(tr.amount),
    }
}

export function AutomationEditor({
    automation,
    defaultTrackerId,
    lockTrackerSelection = false,
    onSave,
    onCancel,
    title,
    subtitle,
}: AutomationEditorProps) {
    const { settings } = useSettings()
    const [unrestoredDraft, setUnrestoredDraft] = useState<{
        data: {
            name: string
            isEnabled: boolean
            isRepeating: boolean
            cooldownSeconds: number
            trigger: Trigger
            actions: AutomationAction[]
            trackerIds: number[]
        }
        savedAt: number
    } | null>(() => {
        if (automation) return null
        try {
            const raw = typeof localStorage !== "undefined" ? localStorage.getItem("tracker_squared_draft_automation") : null
            if (!raw) return null
            const parsed = JSON.parse(raw)
            if (!parsed || !parsed.savedAt) {
                localStorage.removeItem("tracker_squared_draft_automation")
                return null
            }
            if (Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
                localStorage.removeItem("tracker_squared_draft_automation")
                return null
            }
            if (parsed.data && (parsed.data.name || (parsed.data.actions && parsed.data.actions.length > 0))) {
                return parsed
            }
        } catch {
            // ignore
        }
        return null
    })

    const [name, setName] = useState<string>(automation?.name || "")
    const [isEnabled, setIsEnabled] = useState<boolean>(automation ? automation.is_enabled : true)
    const [isRepeating, setIsRepeating] = useState<boolean>(() => {
        return automation?.trigger?.operator === "TRUE"
    })
    const [cooldownSeconds, setCooldownSeconds] = useState(automation?.cooldown_seconds ?? 3600)
    const [customCooldown, setCustomCooldown] = useState(
        COOLDOWN_PRESETS.some((p) => p.seconds === (automation?.cooldown_seconds ?? 3600))
            ? ""
            : String(automation?.cooldown_seconds ?? 3600)
    )

    const [customFrequencyValue, setCustomFrequencyValue] = useState<string>(() => {
        const secs = automation?.cooldown_seconds ?? 3600
        if (FREQUENCY_PRESETS.some((p) => p.seconds === secs)) return ""
        if (secs % 86400 === 0) return String(secs / 86400)
        if (secs % 3600 === 0) return String(secs / 3600)
        if (secs % 60 === 0) return String(secs / 60)
        return String(secs)
    })

    const [customFrequencyUnit, setCustomFrequencyUnit] = useState<FrequencyUnit>(() => {
        const secs = automation?.cooldown_seconds ?? 3600
        if (secs % 86400 === 0 && secs >= 86400) return "days"
        if (secs % 3600 === 0 && secs >= 3600) return "hours"
        if (secs % 60 === 0 && secs >= 60) return "minutes"
        return "seconds"
    })

    const [trigger, setTrigger] = useState<Trigger>(() => {
        if (automation?.trigger) {
            const raw = JSON.parse(JSON.stringify(automation.trigger))
            if (isGroupTrigger(raw)) return raw
            return {
                operator: "AND",
                triggers: [raw],
            }
        }
        return {
            operator: "AND",
            triggers: [{ ...DEFAULT_LEAF }],
        }
    })

    const isTimer = hasTimerTrigger(trigger)

    const [actions, setActions] = useState<AutomationAction[]>(() => {
        if (automation?.actions && automation.actions.length > 0) {
            return JSON.parse(JSON.stringify(automation.actions))
        }
        return [
            {
                action_type: "notification",
                action_target: "send",
                action_payload: { message: "Low ratio or threshold triggered on tracker!" },
            },
        ]
    })

    const [availableTrackers, setAvailableTrackers] = useState<Tracker[]>([])
    const [selectedTrackerIds, setSelectedTrackerIds] = useState<Set<number>>(() => {
        if (lockTrackerSelection && defaultTrackerId != null) {
            return new Set([defaultTrackerId])
        }
        if (automation?.trackers) {
            return new Set(automation.trackers.map((t) => t.tracker_id))
        }
        if (defaultTrackerId != null) {
            return new Set([defaultTrackerId])
        }
        return new Set()
    })

    const [trackerSearch, setTrackerSearch] = useState("")
    const [isSaving, setIsSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // Autosave draft for new automations with 500ms debounce
    useEffect(() => {
        if (automation) return
        if (!name.trim() && actions.length === 0) return

        const timer = setTimeout(() => {
            const draftPayload = {
                data: {
                    name,
                    isEnabled,
                    isRepeating,
                    cooldownSeconds,
                    trigger,
                    actions,
                    trackerIds: Array.from(selectedTrackerIds),
                },
                savedAt: Date.now(),
            }
            localStorage.setItem("tracker_squared_draft_automation", JSON.stringify(draftPayload))
        }, 500)

        return () => clearTimeout(timer)
    }, [automation, name, isEnabled, isRepeating, cooldownSeconds, trigger, actions, selectedTrackerIds])

    const handleRestoreDraft = () => {
        if (unrestoredDraft?.data) {
            const d = unrestoredDraft.data
            if (d.name) setName(d.name)
            if (d.isEnabled !== undefined) setIsEnabled(d.isEnabled)
            if (d.isRepeating !== undefined) setIsRepeating(d.isRepeating)
            if (d.cooldownSeconds !== undefined) setCooldownSeconds(d.cooldownSeconds)
            if (d.trigger) setTrigger(d.trigger)
            if (d.actions && d.actions.length > 0) setActions(d.actions)
            if (Array.isArray(d.trackerIds) && d.trackerIds.length > 0 && !lockTrackerSelection) {
                setSelectedTrackerIds(new Set(d.trackerIds))
            }
        }
        setUnrestoredDraft(null)
    }

    const handleDiscardDraft = () => {
        localStorage.removeItem("tracker_squared_draft_automation")
        setUnrestoredDraft(null)
    }

    useEffect(() => {
        let ignore = false
        getTrackers()
            .then((data) => {
                if (!ignore) {
                    setAvailableTrackers(data)
                    // If creating a brand new automation and no tracker selected yet, default to first available tracker
                    if (!automation && defaultTrackerId == null && data.length > 0) {
                        setSelectedTrackerIds((prev) => {
                            if (prev.size === 0) {
                                return new Set([data[0].id])
                            }
                            return prev
                        })
                    }
                }
            })
            .catch((err) => {
                console.error("Failed to load trackers for automation editor", err)
            })
        return () => {
            ignore = true
        }
    }, [automation, defaultTrackerId])

    const handleSwitchToConditional = () => {
        setIsRepeating(false)
        if (isRepeatingTrigger(trigger)) {
            setTrigger({
                operator: "AND",
                triggers: [{ ...DEFAULT_LEAF }],
            })
        }
    }

    const toggleTracker = (id: number) => {
        if (lockTrackerSelection) return
        setSelectedTrackerIds((prev) => {
            const next = new Set(prev)
            if (next.has(id)) {
                next.delete(id)
            } else {
                next.add(id)
            }
            return next
        })
    }

    const selectAllTrackers = () => {
        if (lockTrackerSelection) return
        setSelectedTrackerIds(new Set(availableTrackers.map((t) => t.id)))
    }

    const clearAllTrackers = () => {
        if (lockTrackerSelection) return
        setSelectedTrackerIds(new Set())
    }

    const handleCooldownPreset = (secs: number) => {
        setCooldownSeconds(secs)
        setCustomCooldown("")
    }

    const handleCustomCooldown = (valStr: string) => {
        setCustomCooldown(valStr)
        const parsed = parseInt(valStr, 10)
        if (!Number.isNaN(parsed) && parsed >= 0) {
            setCooldownSeconds(parsed)
        }
    }

    const handleFrequencyPreset = (secs: number) => {
        setCooldownSeconds(secs)
        setCustomFrequencyValue("")
    }

    const handleCustomFrequencyChange = (valStr: string, unit: FrequencyUnit) => {
        setCustomFrequencyValue(valStr)
        setCustomFrequencyUnit(unit)
        const val = parseFloat(valStr)
        if (!Number.isNaN(val) && val > 0) {
            let multiplier = 1
            if (unit === "minutes") multiplier = 60
            else if (unit === "hours") multiplier = 3600
            else if (unit === "days") multiplier = 86400
            setCooldownSeconds(Math.round(val * multiplier))
        }
    }

    const trackerAction = actions.find((a) => a.action_type === "tracker")
    const isTrackerActionActive = Boolean(trackerAction)
    const trackerActionTrackerId = trackerAction?.action_payload?.tracker_id
        ? parseInt(trackerAction.action_payload.tracker_id, 10)
        : defaultTrackerId || availableTrackers[0]?.id
    const trackerActionTracker = availableTrackers.find((t) => t.id === trackerActionTrackerId)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        if (!name.trim()) {
            setError("Please enter a name for this automation.")
            return
        }

        if (actions.length === 0) {
            setError("Please configure at least one action.")
            return
        }

        // Expand multi-target actions for backend compatibility
        const finalActions: AutomationAction[] = []
        for (const act of actions) {
            if (act.action_type === "prowlarr" && act.action_target === "set_tracker_active" && act.action_payload?.tracker_ids) {
                const ids = act.action_payload.tracker_ids.split(",").filter(Boolean)
                if (ids.length > 1) {
                    for (const tid of ids) {
                        finalActions.push({
                            action_type: "prowlarr",
                            action_target: "set_tracker_active",
                            action_payload: {
                                tracker_id: tid,
                                set_active: act.action_payload.set_active || "false",
                            },
                        })
                    }
                    continue
                }
            }

            if (act.action_type === "prowlarr" && act.action_payload?.indexer_ids) {
                const idxs = act.action_payload.indexer_ids.split(",").filter(Boolean)
                if (idxs.length > 1) {
                    for (const idx of idxs) {
                        const payload: Record<string, string> = {
                            tracker_prowlarr_id: idx,
                        }
                        if (act.action_target === "set_sync_profile") {
                            payload.sync_profile_id = act.action_payload.sync_profile_id || "1"
                        } else {
                            payload.set_active = act.action_payload.set_active || "false"
                        }
                        finalActions.push({
                            action_type: "prowlarr",
                            action_target: act.action_target,
                            action_payload: payload,
                        })
                    }
                    continue
                }
            }

            finalActions.push(act)
        }

        // Target Trackers: if tracker action is active, lock to that single tracker
        const finalTrackerIds = isTrackerActionActive && trackerActionTrackerId
            ? [trackerActionTrackerId]
            : lockTrackerSelection && defaultTrackerId != null
            ? [defaultTrackerId]
            : Array.from(selectedTrackerIds)

        if (finalTrackerIds.length === 0) {
            setError("Please select at least one tracker. An automation must have a tracker linked to it.")
            return
        }

        const finalTrigger: Trigger = isRepeating
            ? { operator: "TRUE", triggers: [] }
            : normalizeTriggerForBackend(trigger)

        setIsSaving(true)
        try {
            await onSave({
                name: name.trim(),
                is_enabled: isEnabled,
                cooldown_seconds: isTimer ? 0 : cooldownSeconds,
                trigger: finalTrigger,
                actions: finalActions,
                tracker_ids: finalTrackerIds,
            })
            if (!automation) {
                localStorage.removeItem("tracker_squared_draft_automation")
            }
        } catch (err) {
            console.error("Save error in AutomationEditor", err)
            setError(err instanceof Error ? err.message : "Failed to save automation.")
        } finally {
            setIsSaving(false)
        }
    }

    const filteredTrackers = availableTrackers.filter((t) => {
        if (!trackerSearch.trim()) return true
        const q = trackerSearch.toLowerCase()
        return t.name.toLowerCase().includes(q) || trackerLabel(t).toLowerCase().includes(q)
    })

    const lockedTracker = availableTrackers.find((t) => t.id === defaultTrackerId)

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* Unsaved Draft Alert Banner */}
            {unrestoredDraft && (
                <div className="p-3 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 rounded-xl flex items-center justify-between text-xs text-blue-700 dark:text-blue-300">
                    <div className="flex items-center gap-1.5">
                        <span>
                            Unsaved draft found from <strong>{formatTimestamp(new Date(unrestoredDraft.savedAt), settings.timeFormat)}</strong>. Restore or Discard?
                        </span>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={handleRestoreDraft}
                            className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                        >
                            Restore
                        </button>
                        <button
                            type="button"
                            onClick={handleDiscardDraft}
                            className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                            Discard
                        </button>
                    </div>
                </div>
            )}

            {/* Optional Header info */}
            {(title || subtitle) && (
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                    {title && <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h2>}
                    {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
                </div>
            )}

            {error && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {error}
                </div>
            )}

            {/* Section 1: Name & Status */}
            <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2 space-y-1">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                            Automation Name *
                        </label>
                        <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Daily Ratio Sync or Auto-Freeleech"
                            className="w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400 dark:placeholder-slate-500"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                            Status
                        </label>
                        <button
                            type="button"
                            onClick={() => setIsEnabled((prev) => !prev)}
                            className={`w-full h-10 inline-flex items-center justify-center gap-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                isEnabled
                                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shadow-2xs"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                            }`}
                        >
                            <span className={`w-2 h-2 rounded-full ${isEnabled ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />
                            {isEnabled ? "Active" : "Paused"}
                        </button>
                    </div>
                </div>

                {/* Automation Type Switcher */}
                <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                        Schedule Type
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                            type="button"
                            onClick={handleSwitchToConditional}
                            className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                !isRepeating
                                    ? "bg-blue-50/80 dark:bg-blue-950/30 border-blue-500 dark:border-blue-500 ring-2 ring-blue-500/20 shadow-2xs"
                                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-300"
                            }`}
                        >
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                !isRepeating ? "bg-blue-600 text-white shadow-xs" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                            }`}>
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                                </svg>
                            </div>
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <span className={`text-xs font-bold ${!isRepeating ? "text-blue-950 dark:text-blue-200" : "text-slate-800 dark:text-slate-200"}`}>
                                        Conditional Rule
                                    </span>
                                    {!isRepeating && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                    )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                    Evaluates metric rules (ratio, buffer), delta changes, or target date/time timers.
                                </p>
                            </div>
                        </button>

                        <button
                            type="button"
                            onClick={() => setIsRepeating(true)}
                            className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                isRepeating
                                    ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-500 dark:border-amber-500 ring-2 ring-amber-500/20 shadow-2xs"
                                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-300"
                            }`}
                        >
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                isRepeating ? "bg-amber-600 text-white shadow-xs" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                            }`}>
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                            </div>
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <span className={`text-xs font-bold ${isRepeating ? "text-amber-950 dark:text-amber-200" : "text-slate-800 dark:text-slate-200"}`}>
                                        Repeating Automation
                                    </span>
                                    {isRepeating && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                                    )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                    Runs automatically on a countdown timer without condition checks.
                                </p>
                            </div>
                        </button>
                    </div>
                </div>

                {/* Conditional Mode: Cooldown Settings (Not applicable for Timer triggers) */}
                {!isRepeating && !isTimer && (
                    <div className="space-y-1.5 pt-1">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                            Cooldown Period
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Minimum duration required between triggers so this automation does not re-fire on every sync.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                            {COOLDOWN_PRESETS.map((p) => {
                                const isSelected = cooldownSeconds === p.seconds && !customCooldown
                                return (
                                    <button
                                        key={p.seconds}
                                        type="button"
                                        onClick={() => handleCooldownPreset(p.seconds)}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                                            isSelected
                                                ? "bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500 shadow-xs"
                                                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                                        }`}
                                    >
                                        {p.label}
                                    </button>
                                )
                            })}

                            <div className="flex items-center gap-1 ml-1">
                                <input
                                    type="number"
                                    min="0"
                                    placeholder=""
                                    value={customCooldown}
                                    onChange={(e) => handleCustomCooldown(e.target.value)}
                                    className="w-28 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">seconds</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Section 2: Repeating Mode Frequency OR Conditional Mode Tree */}
            {isRepeating ? (
                /* Repeating Automation: Frequency Configuration (No Trigger Conditions) */
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                            Trigger Frequency
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Set the repeating frequency for this countdown automation.
                        </p>
                    </div>

                    {/* Frequency Presets */}
                    <div className="flex flex-wrap items-center gap-2">
                        {FREQUENCY_PRESETS.map((p) => {
                            const isSelected = cooldownSeconds === p.seconds && !customFrequencyValue
                            return (
                                <button
                                    key={p.seconds}
                                    type="button"
                                    onClick={() => handleFrequencyPreset(p.seconds)}
                                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                                        isSelected
                                            ? "bg-amber-600 dark:bg-amber-500 text-white border-amber-600 dark:border-amber-500 shadow-xs"
                                            : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                                    }`}
                                >
                                    {p.label}
                                </button>
                            )
                        })}
                    </div>

                    {/* Custom Interval Input with Unit Selector */}
                    <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Custom frequency:</span>
                        <div className="flex items-center gap-1.5">
                            <input
                                type="number"
                                min="1"
                                placeholder="Amount"
                                value={customFrequencyValue}
                                onChange={(e) => handleCustomFrequencyChange(e.target.value, customFrequencyUnit)}
                                className="w-24 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <CustomSelect<FrequencyUnit>
                                value={customFrequencyUnit}
                                onChange={(unit) => handleCustomFrequencyChange(customFrequencyValue, unit)}
                                options={[
                                    { value: "minutes", label: "Minutes" },
                                    { value: "hours", label: "Hours" },
                                    { value: "days", label: "Days" },
                                    { value: "seconds", label: "Seconds" },
                                ]}
                                aria-label="Frequency unit"
                            />
                        </div>
                    </div>
                </div>
            ) : (
                /* Conditional Mode: Full Trigger Tree */
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                        <div>
                            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                Trigger Conditions
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Evaluate metrics (ratio, buffer, tokens) or specific date &amp; time triggers.
                            </p>
                        </div>
                    </div>

                    <TriggerTreeBuilder trigger={trigger} onChange={setTrigger} />
                </div>
            )}

            {/* Section 3: Dispatched Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Dispatched Actions
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Actions executed when condition evaluates to true on any assigned tracker.
                    </p>
                </div>

                <ActionPipelineBuilder
                    actions={actions}
                    onChange={setActions}
                    availableTrackers={availableTrackers}
                    defaultTrackerId={defaultTrackerId}
                    onTrackerActionSelectedTrackerChange={(tId) => {
                        if (tId) {
                            setSelectedTrackerIds(new Set([tId]))
                        }
                    }}
                />
            </div>

            {/* Section 4: Target Trackers */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                Target Trackers
                            </h3>
                            <span className="text-[11px] font-bold text-rose-500 dark:text-rose-400">
                                * Required
                            </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {lockTrackerSelection
                                ? "This rule is configured for the current tracker."
                                : "Select at least one tracker this automation monitors."}
                        </p>
                    </div>

                    {!lockTrackerSelection && !isTrackerActionActive && (
                        <div className="flex items-center gap-2 text-xs">
                            <button
                                type="button"
                                onClick={selectAllTrackers}
                                className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                            >
                                Select All
                            </button>
                            <span className="text-slate-300 dark:text-slate-600">|</span>
                            <button
                                type="button"
                                onClick={clearAllTrackers}
                                className="font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                                Clear
                            </button>
                        </div>
                    )}
                </div>

                {isTrackerActionActive ? (
                    <div className="p-3.5 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-center gap-3 shadow-2xs">
                        <svg className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                        </svg>
                        <div>
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-300 block">
                                Target Trackers Locked to {trackerActionTracker?.name || `Tracker #${trackerActionTrackerId}`}
                            </span>
                            <span className="text-[11px] text-amber-700 dark:text-amber-400 block">
                                Target trackers are disabled and automatically locked because this automation includes a Native Tracker Action.
                            </span>
                        </div>
                    </div>
                ) : lockTrackerSelection ? (
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-xs">
                            {lockedTracker?.name?.charAt(0).toUpperCase() || "T"}
                        </div>
                        <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                                {lockedTracker?.name || `Tracker #${defaultTrackerId}`}
                            </span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 block">
                                {lockedTracker?.url || "Attached to this tracker"}
                            </span>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {availableTrackers.length > 6 && (
                            <input
                                type="text"
                                placeholder="Search trackers..."
                                value={trackerSearch}
                                onChange={(e) => setTrackerSearch(e.target.value)}
                                className="w-full px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs placeholder-slate-400 dark:placeholder-slate-500"
                            />
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1 border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/40 dark:bg-slate-900/80">
                            {filteredTrackers.map((t) => {
                                const isSelected = selectedTrackerIds.has(t.id)
                                return (
                                    <label
                                        key={t.id}
                                        className={`flex items-center gap-2.5 p-2 rounded-lg border transition-all cursor-pointer ${
                                            isSelected
                                                ? "bg-blue-50/80 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 shadow-2xs"
                                                : "bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleTracker(t.id)}
                                            className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-700 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                                        />
                                        <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                                            {t.definition?.abbr || t.name.charAt(0)}
                                        </span>
                                        <span className="text-xs font-bold truncate">{t.name}</span>
                                    </label>
                                )
                            })}
                        </div>

                        {!lockTrackerSelection && !isTrackerActionActive && selectedTrackerIds.size === 0 && (
                            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg px-3 py-1.5">
                                Please select at least one tracker. An automation must have a tracker linked to it.
                            </p>
                        )}
                    </div>
                )}
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={isSaving}
                        className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition cursor-pointer"
                    >
                        Cancel
                    </button>
                )}
                <button
                    type="submit"
                    disabled={isSaving || (!lockTrackerSelection && !isTrackerActionActive && selectedTrackerIds.size === 0)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-xs transition cursor-pointer"
                >
                    {isSaving ? (
                        <>
                            <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                            </svg>
                            <span>Saving...</span>
                        </>
                    ) : (
                        <span>Save Automation</span>
                    )}
                </button>
            </div>
        </form>
    )
}
