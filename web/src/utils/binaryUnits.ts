import type { Trigger, MetricType, ComparisonOperator, LogicalOperator } from "../types/automation"
import { isGroupTrigger, isChangeTrigger } from "../types/automation"
import { TRACKER_EVENT_KIND_LABELS } from "../types/trackerEvents"
import { formatTriggerTime } from "./format"

export const MIB_BYTES = 1024 * 1024
export const GIB_BYTES = 1024 * 1024 * 1024
export const TIB_BYTES = 1024 * 1024 * 1024 * 1024

export type BinaryUnit = "MiB" | "GiB" | "TiB"

export function bytesToBinaryUnit(bytes: number): { value: number; unit: BinaryUnit } {
    if (Math.abs(bytes) >= TIB_BYTES) {
        return { value: Number((bytes / TIB_BYTES).toFixed(2)), unit: "TiB" }
    }
    if (Math.abs(bytes) >= GIB_BYTES) {
        return { value: Number((bytes / GIB_BYTES).toFixed(2)), unit: "GiB" }
    }
    return { value: Number((bytes / MIB_BYTES).toFixed(2)), unit: "MiB" }
}

export function binaryUnitToBytes(value: number, unit: BinaryUnit): number {
    switch (unit) {
        case "TiB":
            return Math.round(value * TIB_BYTES)
        case "GiB":
            return Math.round(value * GIB_BYTES)
        case "MiB":
            return Math.round(value * MIB_BYTES)
    }
}

export function formatMetricLabel(metric: MetricType): string {
    switch (metric) {
        case "ratio":
            return "Ratio"
        case "buffer":
            return "Buffer"
        case "bonus_points":
            return "Bonus Points"
        case "tokens":
            return "Tokens"
        case "trigger_time":
            return "Trigger Time"
        default:
            return metric
    }
}

export function formatOperatorLabel(op: ComparisonOperator | LogicalOperator): string {
    return op
}

export function formatLeafAmount(metric: MetricType, amount: number | string): string {
    if (metric === "trigger_time") {
        return formatTriggerTime(String(amount))
    }
    const num = typeof amount === "number" ? amount : parseFloat(amount) || 0
    if (metric === "buffer") {
        const { value, unit } = bytesToBinaryUnit(num)
        return `${value} ${unit}`
    }
    if (metric === "ratio") {
        return num.toFixed(2)
    }
    if (metric === "bonus_points" || metric === "tokens") {
        return num.toLocaleString()
    }
    return String(amount)
}

export function formatTriggerSummary(trigger?: Trigger | null): string {
    if (!trigger) return "No condition set"

    if (isChangeTrigger(trigger)) {
        const timeframe = trigger.amount && trigger.amount.trim() ? `past ${trigger.amount}` : "previous check"
        const child = trigger.triggers && trigger.triggers.length > 0 ? formatTriggerSummary(trigger.triggers[0]) : "No condition"
        return `Change (${timeframe}): ${child}`
    }

    if (isGroupTrigger(trigger)) {
        if (trigger.operator === "TRUE") {
            return "Repeats on schedule"
        }
        if (!trigger.triggers || trigger.triggers.length === 0) {
            return "Always (No rules)"
        }
        if (trigger.operator === "NOT") {
            const child = trigger.triggers[0] ? formatTriggerSummary(trigger.triggers[0]) : "Empty"
            return `NOT (${child})`
        }
        const children = trigger.triggers.map((t) => {
            const str = formatTriggerSummary(t)
            return isGroupTrigger(t) && t.triggers && t.triggers.length > 1 ? `(${str})` : str
        })
        return children.join(` ${trigger.operator} `)
    }

    switch (trigger.operator) {
        case "event_started":
            return `${TRACKER_EVENT_KIND_LABELS[trigger.kind]} starts`
        case "event_ended":
            return `${TRACKER_EVENT_KIND_LABELS[trigger.kind]} ends`
        case "event_active":
            return `${TRACKER_EVENT_KIND_LABELS[trigger.kind]} ongoing`
        case "has_freeleech":
            return "User freeleech active"
    }

    const metric = formatMetricLabel(trigger.metric)
    const op = trigger.operator
    const val = formatLeafAmount(trigger.metric, trigger.amount)
    if (trigger.metric === "trigger_time") {
        return `${metric}: ${val}`
    }
    return `${metric} ${op} ${val}`
}

export function formatCooldown(seconds: number): string {
    if (seconds <= 0) return "No cooldown"
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) {
        const mins = Math.floor(seconds / 60)
        return `${mins}m`
    }
    if (seconds < 86400) {
        const hrs = Math.floor(seconds / 3600)
        const mins = Math.floor((seconds % 3600) / 60)
        return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
    }
    const days = Math.floor(seconds / 86400)
    const hrs = Math.floor((seconds % 86400) / 3600)
    return hrs > 0 ? `${days}d ${hrs}h` : `${days}d`
}
