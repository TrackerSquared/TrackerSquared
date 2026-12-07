export type MetricType = "ratio" | "buffer" | "bonus_points" | "tokens" | "trigger_time"

export type ComparisonOperator = "==" | "<=" | "<" | ">" | ">=" | "!="
export type LogicalOperator = "AND" | "OR" | "NOT" | "TRUE"
export type ChangeOperator = "change"
export type OperatorType = ComparisonOperator | LogicalOperator | ChangeOperator

export interface LeafTrigger {
    operator: ComparisonOperator
    metric: MetricType
    amount: number | string // ratio float, buffer in raw bytes, bonus points float, tokens count, or date-time string
    triggers?: never
}

export interface GroupTrigger {
    operator: LogicalOperator
    triggers?: Trigger[]
    metric?: never
    amount?: never
}

export interface ChangeTrigger {
    operator: ChangeOperator
    amount?: string // Lookback duration, e.g. "1m" (previous sync), "1h", "24h"
    triggers?: Trigger[] // exactly 1 child in backend: LeafTrigger or GroupTrigger
    metric?: never
}

export type Trigger = LeafTrigger | GroupTrigger | ChangeTrigger

export function isChangeTrigger(trigger?: Trigger | null): trigger is ChangeTrigger {
    if (!trigger) return false
    return trigger.operator === "change"
}

export function isGroupTrigger(trigger: Trigger): trigger is GroupTrigger {
    return (
        trigger.operator === "AND" ||
        trigger.operator === "OR" ||
        trigger.operator === "NOT" ||
        trigger.operator === "TRUE" ||
        (trigger.operator !== "change" && Array.isArray((trigger as GroupTrigger).triggers))
    )
}

export function isRepeatingTrigger(trigger?: Trigger | null): boolean {
    if (!trigger) return false
    return trigger.operator === "TRUE"
}

export function hasTimerTrigger(trigger?: Trigger | null): boolean {
    if (!trigger) return false
    if (isChangeTrigger(trigger)) {
        return trigger.triggers ? trigger.triggers.some(hasTimerTrigger) : false
    }
    if (!isGroupTrigger(trigger)) {
        return trigger.metric === "trigger_time"
    }
    if (trigger.triggers) {
        return trigger.triggers.some(hasTimerTrigger)
    }
    return false
}

export const DEFAULT_LEAF: LeafTrigger = {
    metric: "ratio",
    operator: "<",
    amount: 1.0,
}

export const DEFAULT_CHANGE_LEAF: LeafTrigger = {
    metric: "tokens",
    operator: ">",
    amount: 0,
}

// "Previous sync": a change compares with the latest point at least this much older, and
// syncs are far more than a minute apart, so 1m lands on the previous one.
export const PREVIOUS_SYNC_AMOUNT = "1m"

export const DEFAULT_CHANGE_TRIGGER: ChangeTrigger = {
    operator: "change",
    amount: PREVIOUS_SYNC_AMOUNT,
    triggers: [
        {
            operator: "AND",
            triggers: [{ ...DEFAULT_CHANGE_LEAF }],
        },
    ],
}

export const DEFAULT_GROUP: GroupTrigger = {
    operator: "AND",
    triggers: [{ ...DEFAULT_LEAF }],
}

export type ActionType = "tracker" | "prowlarr" | "notification"

export type ProwlarrActionTarget = "set_indexer_active" | "set_tracker_active" | "set_sync_profile" | "set_priority"
export type NotificationActionTarget = "send"
export type ActionTarget = ProwlarrActionTarget | NotificationActionTarget | string

export interface AutomationAction {
    action_type: ActionType
    action_target: ActionTarget
    action_payload: Record<string, string>
}

export type Action = AutomationAction


export interface TrackerAutomationLink {
    tracker_slug: string
    automation_id: number
    last_triggered: string // ISO string or empty
}

export interface Automation {
    id: number
    name: string
    is_enabled: boolean
    cooldown_seconds: number
    trigger: Trigger
    actions: AutomationAction[]
    trackers: TrackerAutomationLink[]
}

export interface CreateAutomationInput {
    name: string
    is_enabled: boolean
    cooldown_seconds: number
    trigger: Trigger
    actions: AutomationAction[]
    tracker_slugs?: string[]
}

export interface UpdateAutomationInput {
    name?: string
    is_enabled?: boolean
    cooldown_seconds?: number
    trigger?: Trigger
    actions?: AutomationAction[]
}
