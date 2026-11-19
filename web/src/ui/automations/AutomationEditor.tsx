import { queries } from "../../api/queries"
import React, { useState, useEffect, useMemo, type ReactNode } from "react"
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
import { useQuery } from "@tanstack/react-query"
import { useSettings } from "../../context/SettingsContext"
import { formatTimestamp } from "../../utils/format"
import { storageKey } from "../../utils/viewState"
import { Button } from "../../components/ui/Button"
import { RefreshIcon } from "../../components/ui/icons"
import { Alert } from "../../components/ui/Alert"
import { inputClass } from "../../components/ui/formStyles"
import { TrackerAvatar } from "../../components/ui/TrackerAvatar"
import { TrackerMultiSelect } from "../../components/common/TrackerMultiSelect"
import { DRAWER_BODY_CLASS, DRAWER_FOOTER_CLASS } from "../../components/common/drawerStyles"
import { actionProblem } from "./automationSummary"

const DRAFT_KEY = storageKey("automations", "draft")

interface AutomationEditorProps {
    automation?: Automation | null
    defaultTrackerSlug?: string
    lockTrackerSelection?: boolean
    onSave: (data: CreateAutomationInput) => Promise<void>
    // Footer controls: at the left (e.g. delete), and beside Save (e.g. test).
    footerStart?: ReactNode
    footerActions?: ReactNode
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
    defaultTrackerSlug,
    lockTrackerSelection = false,
    onSave,
    footerStart,
    footerActions,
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
            trackerSlugs: string[]
        }
        savedAt: number
    } | null>(() => {
        if (automation) return null
        try {
            const raw = typeof localStorage !== "undefined" ? localStorage.getItem(DRAFT_KEY) : null
            if (!raw) return null
            const parsed = JSON.parse(raw)
            if (!parsed || !parsed.savedAt) {
                localStorage.removeItem(DRAFT_KEY)
                return null
            }
            if (Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
                localStorage.removeItem(DRAFT_KEY)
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

    const { data: trackersData } = useQuery(queries.trackers.list())
    const availableTrackers = useMemo(() => trackersData ?? [], [trackersData])
    const [selectedTrackerSlugs, setSelectedTrackerSlugs] = useState<Set<string>>(() => {
        if (lockTrackerSelection && defaultTrackerSlug != null) {
            return new Set([defaultTrackerSlug])
        }
        if (automation?.trackers) {
            return new Set(automation.trackers.map((t) => t.tracker_slug))
        }
        if (defaultTrackerSlug != null) {
            return new Set([defaultTrackerSlug])
        }
        return new Set()
    })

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
                    trackerSlugs: Array.from(selectedTrackerSlugs),
                },
                savedAt: Date.now(),
            }
            localStorage.setItem(DRAFT_KEY, JSON.stringify(draftPayload))
        }, 500)

        return () => clearTimeout(timer)
    }, [automation, name, isEnabled, isRepeating, cooldownSeconds, trigger, actions, selectedTrackerSlugs])

    const handleRestoreDraft = () => {
        if (unrestoredDraft?.data) {
            const d = unrestoredDraft.data
            if (d.name) setName(d.name)
            if (d.isEnabled !== undefined) setIsEnabled(d.isEnabled)
            if (d.isRepeating !== undefined) setIsRepeating(d.isRepeating)
            if (d.cooldownSeconds !== undefined) setCooldownSeconds(d.cooldownSeconds)
            if (d.trigger) setTrigger(d.trigger)
            if (d.actions && d.actions.length > 0) setActions(d.actions)
            if (Array.isArray(d.trackerSlugs) && d.trackerSlugs.length > 0 && !lockTrackerSelection) {
                setSelectedTrackerSlugs(new Set(d.trackerSlugs))
            }
        }
        setUnrestoredDraft(null)
    }

    const handleDiscardDraft = () => {
        localStorage.removeItem(DRAFT_KEY)
        setUnrestoredDraft(null)
    }

    // A new automation with no tracker chosen starts on the first tracker,
    // once the list is in.
    const [defaultApplied, setDefaultApplied] = useState(false)
    if (!defaultApplied && trackersData) {
        setDefaultApplied(true)
        if (!automation && defaultTrackerSlug == null && trackersData.length > 0 && selectedTrackerSlugs.size === 0) {
            setSelectedTrackerSlugs(new Set([trackersData[0].slug]))
        }
    }

    const handleSwitchToConditional = () => {
        setIsRepeating(false)
        if (isRepeatingTrigger(trigger)) {
            setTrigger({
                operator: "AND",
                triggers: [{ ...DEFAULT_LEAF }],
            })
        }
    }

    const selectAllTrackers = () => {
        if (lockTrackerSelection) return
        setSelectedTrackerSlugs(new Set(availableTrackers.map((t) => t.slug)))
    }

    const clearAllTrackers = () => {
        if (lockTrackerSelection) return
        setSelectedTrackerSlugs(new Set())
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
    const trackerActionTrackerSlug = trackerAction?.action_payload?.tracker_slug
        || defaultTrackerSlug || availableTrackers[0]?.slug
    const trackerActionTracker = availableTrackers.find((t) => t.slug === trackerActionTrackerSlug)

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

        const problem = actionProblem(actions)
        if (problem) {
            setError(problem)
            return
        }

        // Expand multi-target actions for backend compatibility
        const finalActions: AutomationAction[] = []
        for (const act of actions) {
            if (act.action_type === "prowlarr" && act.action_target === "set_tracker_active" && act.action_payload?.tracker_slugs) {
                const ids = act.action_payload.tracker_slugs.split(",").filter(Boolean)
                if (ids.length > 1) {
                    for (const tid of ids) {
                        finalActions.push({
                            action_type: "prowlarr",
                            action_target: "set_tracker_active",
                            action_payload: {
                                tracker_slug: tid,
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
        const finalTrackerSlugs = isTrackerActionActive && trackerActionTrackerSlug
            ? [trackerActionTrackerSlug]
            : lockTrackerSelection && defaultTrackerSlug != null
            ? [defaultTrackerSlug]
            : Array.from(selectedTrackerSlugs)

        if (finalTrackerSlugs.length === 0) {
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
                tracker_slugs: finalTrackerSlugs,
            })
            if (!automation) {
                localStorage.removeItem(DRAFT_KEY)
            }
        } catch (err) {
            console.error("Save error in AutomationEditor", err)
            setError(err instanceof Error ? err.message : "Failed to save automation.")
        } finally {
            setIsSaving(false)
        }
    }

    const lockedTracker = availableTrackers.find((t) => t.slug === defaultTrackerSlug)

    return (
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
            <div className={`${DRAWER_BODY_CLASS} space-y-6`}>
                {/* Unsaved Draft Alert Banner */}
                {unrestoredDraft && (
                    <Alert
                        tone="info"
                        action={
                            <>
                                <Button size="sm" variant="primary" onClick={handleRestoreDraft}>
                                    Restore
                                </Button>
                                <Button size="sm" variant="ghost" onClick={handleDiscardDraft}>
                                    Discard
                                </Button>
                            </>
                        }
                    >
                        Unsaved draft found from <strong>{formatTimestamp(new Date(unrestoredDraft.savedAt), settings.timeFormat)}</strong>.
                    </Alert>
                )}

                {error && (
                    <Alert tone="error">{error}</Alert>
                )}

                {/* Section 1: Name & Status */}
                <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="sm:col-span-2 space-y-1">
                            <label className="text-xs font-bold text-fg-secondary uppercase tracking-wider block">
                                Automation Name *
                            </label>
                            <input
                                type="text"
                                required
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Say what it does, e.g. Ratio below 1.0 → disable in Prowlarr"
                                className={`${inputClass("md")} w-full`}
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-fg-secondary uppercase tracking-wider block">
                                Status
                            </label>
                            <button
                                type="button"
                                onClick={() => setIsEnabled((prev) => !prev)}
                                className={`w-full h-10 inline-flex items-center justify-center gap-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                    isEnabled
                                        ? "bg-success-soft text-success-strong border-success-line shadow-2xs"
                                        : "bg-muted text-fg-muted border-line-strong"
                                }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${isEnabled ? "bg-success animate-pulse" : "bg-fg-subtle"}`} />
                                {isEnabled ? "Active" : "Paused"}
                            </button>
                        </div>
                    </div>

                    {/* Automation Type Switcher */}
                    <div className="space-y-1.5 pt-1">
                        <label className="text-xs font-bold text-fg-secondary uppercase tracking-wider block">
                            Schedule Type
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={handleSwitchToConditional}
                                className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                    !isRepeating
                                        ? "bg-accent-soft/80 border-accent ring-2 ring-focus/20 shadow-2xs"
                                        : "bg-raised border-line-strong hover:bg-muted text-fg-secondary"
                                }`}
                            >
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                    !isRepeating ? "bg-accent text-on-solid shadow-xs" : "bg-muted text-fg-muted"
                                }`}>
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                                    </svg>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1.5">
                                        <span className={`text-xs font-bold ${!isRepeating ? "text-accent-strong" : "text-fg"}`}>
                                            Conditional Rule
                                        </span>
                                        {!isRepeating && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                                        )}
                                    </div>
                                    <p className="text-2xs text-fg-muted mt-0.5 leading-snug">
                                        Evaluates metric rules (ratio, buffer), delta changes, or target date/time timers.
                                    </p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setIsRepeating(true)}
                                className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                    isRepeating
                                        ? "bg-warning-soft/80 border-warning ring-2 ring-warning/20 shadow-2xs"
                                        : "bg-raised border-line-strong hover:bg-muted text-fg-secondary"
                                }`}
                            >
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                    isRepeating ? "bg-warning text-on-solid shadow-xs" : "bg-muted text-fg-muted"
                                }`}>
                                    <RefreshIcon className="w-4 h-4" strokeWidth={2.2} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-1.5">
                                        <span className={`text-xs font-bold ${isRepeating ? "text-warning-strong" : "text-fg"}`}>
                                            Repeating Automation
                                        </span>
                                        {isRepeating && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                                        )}
                                    </div>
                                    <p className="text-2xs text-fg-muted mt-0.5 leading-snug">
                                        Runs automatically on a countdown timer without condition checks.
                                    </p>
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Conditional Mode: Cooldown Settings (Not applicable for Timer triggers) */}
                    {!isRepeating && !isTimer && (
                        <div className="space-y-1.5 pt-1">
                            <label className="text-xs font-bold text-fg-secondary uppercase tracking-wider block">
                                Cooldown Period
                            </label>
                            <p className="text-2xs text-fg-muted">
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
                                                    ? "bg-accent text-on-solid border-accent shadow-xs"
                                                    : "bg-raised text-fg-secondary border-line-strong hover:bg-muted"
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
                                        className={`${inputClass("sm")} w-28`}
                                    />
                                    <span className="text-2xs text-fg-subtle font-medium">seconds</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Section 2: Repeating Mode Frequency OR Conditional Mode Tree */}
                {isRepeating ? (
                    /* Repeating Automation: Frequency Configuration (No Trigger Conditions) */
                    <div className="space-y-3 pt-2 border-t border-line-subtle">
                        <div>
                            <h3 className="text-xs font-bold text-fg uppercase tracking-wider">
                                Trigger Frequency
                            </h3>
                            <p className="text-2xs text-fg-muted mt-0.5">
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
                                                ? "bg-warning text-on-solid border-warning shadow-xs"
                                                : "bg-raised text-fg-secondary border-line-strong hover:bg-muted"
                                        }`}
                                    >
                                        {p.label}
                                    </button>
                                )
                            })}
                        </div>

                        {/* Custom Interval Input with Unit Selector */}
                        <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl bg-well border border-line-strong">
                            <span className="text-xs font-semibold text-fg-secondary">Custom frequency:</span>
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="number"
                                    min="1"
                                    placeholder="Amount"
                                    value={customFrequencyValue}
                                    onChange={(e) => handleCustomFrequencyChange(e.target.value, customFrequencyUnit)}
                                    className={`${inputClass("sm")} w-24 font-bold`}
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
                    <div className="space-y-2 pt-2 border-t border-line-subtle">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-xs font-bold text-fg uppercase tracking-wider">
                                    Trigger Conditions
                                </h3>
                                <p className="text-2xs text-fg-muted">
                                    Evaluate metrics (ratio, buffer, tokens) or specific date &amp; time triggers.
                                </p>
                            </div>
                        </div>

                        <TriggerTreeBuilder trigger={trigger} onChange={setTrigger} />
                    </div>
                )}

                {/* Section 3: Actions */}
                <div className="space-y-2 pt-2 border-t border-line-subtle">
                    <div>
                        <h3 className="text-xs font-bold text-fg uppercase tracking-wider">
                            Actions
                        </h3>
                        <p className="text-2xs text-fg-muted">
                            Actions executed when condition evaluates to true on any assigned tracker.
                        </p>
                    </div>

                    <ActionPipelineBuilder
                        actions={actions}
                        onChange={setActions}
                        availableTrackers={availableTrackers}
                        defaultTrackerSlug={defaultTrackerSlug}
                        onTrackerActionSelectedTrackerChange={(tId) => {
                            if (tId) {
                                setSelectedTrackerSlugs(new Set([tId]))
                            }
                        }}
                    />
                </div>

                {/* Section 4: Target Trackers */}
                <div className="space-y-2 pt-2 border-t border-line-subtle">
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-xs font-bold text-fg uppercase tracking-wider">
                                    Target Trackers
                                </h3>
                                <span className="text-2xs font-bold text-danger-fg">
                                    * Required
                                </span>
                            </div>
                            <p className="text-2xs text-fg-muted">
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
                                    className="font-semibold text-accent-fg hover:text-accent-strong cursor-pointer"
                                >
                                    Add all
                                </button>
                                <span className="text-fg-faint">|</span>
                                <button
                                    type="button"
                                    onClick={clearAllTrackers}
                                    className="font-semibold text-fg-muted hover:text-fg-secondary cursor-pointer"
                                >
                                    Clear
                                </button>
                            </div>
                        )}
                    </div>

                    {isTrackerActionActive || lockTrackerSelection ? (
                        <div className="space-y-1.5">
                            <FixedTrackerRow tracker={isTrackerActionActive ? trackerActionTracker : lockedTracker} fallbackSlug={isTrackerActionActive ? trackerActionTrackerSlug : defaultTrackerSlug} />
                            {isTrackerActionActive && (
                                <p className="text-2xs text-fg-muted">
                                    Set by the tracker action: it runs on the tracker it belongs to.
                                </p>
                            )}
                        </div>
                    ) : (
                        <TrackerMultiSelect
                            value={Array.from(selectedTrackerSlugs)}
                            onChange={(ids) => setSelectedTrackerSlugs(new Set(ids))}
                            trackers={availableTrackers}
                            emptyMessage="Add at least one tracker for this automation to watch."
                            aria-label="Add a tracker"
                        />
                    )}
                </div>
            </div>

            {/* Footer: every action for the drawer */}
            <div className={DRAWER_FOOTER_CLASS}>
                <div>{footerStart}</div>
                <div className="flex items-center gap-2.5">
                    {footerActions}
                    <Button
                        variant="primary"
                        type="submit"
                        busy={isSaving}
                        disabled={!lockTrackerSelection && !isTrackerActionActive && selectedTrackerSlugs.size === 0}
                    >
                        Save
                    </Button>
                </div>
            </div>
        </form>
    )
}

// A tracker the automation is tied to and can't be changed here, drawn like a
// row of the tracker picker.
function FixedTrackerRow({ tracker, fallbackSlug }: { tracker?: Tracker; fallbackSlug?: string }) {
    return (
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-line bg-well">
            <TrackerAvatar slug={tracker?.slug} label={tracker?.definition?.abbr} name={tracker?.name} size="2xs" variant="blue" />
            <span className="text-xs font-semibold text-fg truncate">
                {tracker?.name || fallbackSlug}
            </span>
        </div>
    )
}
