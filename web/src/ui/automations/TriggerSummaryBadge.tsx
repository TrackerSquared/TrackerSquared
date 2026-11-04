import React from "react"
import type { Trigger } from "../../types/automation"
import { isGroupTrigger, isChangeTrigger, PREVIOUS_SYNC_AMOUNT } from "../../types/automation"
import {
    formatMetricLabel,
    formatLeafAmount,
} from "../../utils/binaryUnits"

interface TriggerSummaryBadgeProps {
    trigger?: Trigger | null
    compact?: boolean
}

export function TriggerSummaryBadge({ trigger, compact = false }: TriggerSummaryBadgeProps): React.ReactElement {
    if (!trigger) {
        return (
            <span className="inline-flex items-center text-xs text-slate-400 font-medium">
                No trigger configured
            </span>
        )
    }

    if (isChangeTrigger(trigger)) {
        const timeframe = trigger.amount === PREVIOUS_SYNC_AMOUNT ? "prev" : trigger.amount
        return (
            <span className={`inline-flex items-center gap-1.5 ${compact ? "" : "p-1 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 shadow-2xs"}`}>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                    <span className="font-mono font-black">Δ</span>
                    <span>{timeframe}</span>
                </span>
                {trigger.triggers && trigger.triggers.length > 0 ? (
                    <TriggerSummaryBadge trigger={trigger.triggers[0]} compact={compact} />
                ) : (
                    <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">Empty delta</span>
                )}
            </span>
        )
    }

    if (isGroupTrigger(trigger)) {
        if (trigger.operator === "TRUE") {
            return (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs">
                    <svg className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span>Repeating Schedule</span>
                </span>
            )
        }

        if (!trigger.triggers || trigger.triggers.length === 0) {
            return (
                <span className="inline-flex items-center text-xs text-slate-400 dark:text-slate-500 font-medium">
                    Always (No rules)
                </span>
            )
        }

        const op = trigger.operator
        const opColor =
            op === "AND"
                ? "bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/60"
                : op === "OR"
                ? "bg-purple-100 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800/60"
                : "bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"

        if (op === "NOT") {
            return (
                <span className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 shadow-2xs">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${opColor}`}>
                        NOT
                    </span>
                    <TriggerSummaryBadge trigger={trigger.triggers[0]} compact={compact} />
                </span>
            )
        }

        return (
            <div className={`inline-flex flex-wrap items-center gap-1.5 ${compact ? "" : "p-1 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 shadow-2xs"}`}>
                {trigger.triggers.map((child, i) => (
                    <React.Fragment key={i}>
                        {i > 0 && (
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${opColor}`}>
                                {op}
                            </span>
                        )}
                        <TriggerSummaryBadge trigger={child} compact={compact} />
                    </React.Fragment>
                ))}
            </div>
        )
    }

    // Leaf trigger
    const metricLabel = formatMetricLabel(trigger.metric)
    const amountLabel = formatLeafAmount(trigger.metric, trigger.amount)

    if (trigger.metric === "trigger_time") {
        return (
            <span
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-lg border shadow-2xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/60"
                title={`Trigger Time: ${amountLabel}`}
            >
                <span className="font-bold text-indigo-700 dark:text-indigo-400">Trigger Time</span>
                <span className="font-bold text-indigo-950 dark:text-indigo-100">{amountLabel}</span>
            </span>
        )
    }

    const metricStyle =
        trigger.metric === "ratio"
            ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200/80 dark:border-purple-800/60"
            : trigger.metric === "buffer"
            ? "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-800/60"
            : trigger.metric === "bonus_points" || trigger.metric === "tokens"
            ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60"
            : "bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700/60"

    return (
        <span
            className={`inline-flex items-center gap-1 font-mono text-xs font-semibold px-2 py-0.5 rounded-lg border shadow-2xs ${metricStyle}`}
            title={`${metricLabel} ${trigger.operator} ${amountLabel}`}
        >
            <span className="font-sans font-bold">{metricLabel}</span>
            <span className="text-slate-400 dark:text-slate-500 font-bold">{trigger.operator}</span>
            <span className="font-bold">{amountLabel}</span>
        </span>
    )
}
