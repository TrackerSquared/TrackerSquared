import React, { type ReactNode } from "react"
import type { ActionGroup } from "./automationSummary"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { PROWLARR_COLOR, toneStyle } from "../../utils/theme"

const BELL_ICON = (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
    </svg>
)

// The same lightning bolt as the Actions card on the tracker page.
const BOLT_ICON = (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
)

// One colour per kind of action.
const TYPE_COLOR: Record<string, string> = {
    notification: "bg-accent-soft text-accent-strong border-accent-line",
    prowlarr: "bg-tone-soft text-tone-fg border-tone-line",
    tracker: "bg-success-soft text-success-strong border-success-line",
}
const OTHER_COLOR = "bg-well text-fg-secondary border-line-strong"

const TYPE_LABEL: Record<string, { icon: ReactNode; label: string }> = {
    notification: { icon: BELL_ICON, label: "Notification" },
    prowlarr: { icon: <IntegrationLogo name="prowlarr" size="xs" />, label: "Prowlarr" },
    tracker: { icon: BOLT_ICON, label: "Tracker Action" },
}

// A compact chip for one kind of action, e.g. "2× Notification", for lists
// where the details would be noise.
export function ActionCountChip({ group }: { group: ActionGroup }): React.ReactElement {
    const { icon, label } = TYPE_LABEL[group.type] ?? { icon: "▶", label: group.type }
    const text = group.count > 1 ? `${group.count}× ${label}` : label
    return (
        <span
            className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold px-2 py-0.5 rounded-md border ${TYPE_COLOR[group.type] ?? OTHER_COLOR}`}
            style={group.type === "prowlarr" ? toneStyle(PROWLARR_COLOR) : undefined}
            title={text}
        >
            <span className="flex items-center">{icon}</span>
            {text}
        </span>
    )
}
