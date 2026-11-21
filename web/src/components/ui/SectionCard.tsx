import type { ReactNode } from "react"
import { Card } from "./Card"

interface SectionCardProps {
    title: ReactNode
    // A plain icon or logo before the title, drawn at 16px.
    icon?: ReactNode
    // The icon's colour, the accent unless set.
    iconClassName?: string
    // Shown right after the title, e.g. a count.
    badge?: ReactNode
    subtitle?: ReactNode
    // Buttons and controls at the right of the header.
    actions?: ReactNode
    children?: ReactNode
    className?: string
}

// The card every widget on the tracker page sits in: one header style, the
// same padding and border, and a divider between the header and the content.
export function SectionCard({ title, icon, iconClassName = "text-accent-fg", badge, subtitle, actions, children, className = "" }: SectionCardProps) {
    return (
        <Card as="section" className={`p-6 sm:p-7 space-y-4 ${className}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line-subtle">
                {/* Grows to fill the row and wraps a long subtitle, so the actions
                    only drop to their own line once the title would be squeezed. */}
                <div className="min-w-0 flex-1 basis-64">
                    <div className="flex items-center gap-2">
                        {icon && (
                            <span className={`shrink-0 flex items-center ${iconClassName} [&>svg]:w-4 [&>svg]:h-4`}>
                                {icon}
                            </span>
                        )}
                        <h2 className="text-base font-bold text-fg tracking-tight">{title}</h2>
                        {badge}
                    </div>
                    {subtitle && <p className="text-xs text-fg-muted mt-0.5 font-medium">{subtitle}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
            {children}
        </Card>
    )
}

// The body of a card with nothing set up yet: a short explanation and the
// button that sets it up, so the card keeps its shape either way.
export function SectionEmpty({ message, action }: { message: ReactNode; action?: ReactNode }) {
    return (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">{message}</p>
            {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </div>
    )
}

// Placeholder body while a card's content loads.
export function SectionSkeleton() {
    return <div className="h-16 rounded-xl bg-well border border-line-subtle animate-skeleton" />
}

// A small neutral count pill for the badge slot.
export function CountBadge({ count, noun }: { count: number; noun: string }) {
    return (
        <span className="text-2xs font-semibold text-fg-muted bg-muted px-2 py-0.5 rounded-full">
            {count} {count === 1 ? noun : `${noun}s`}
        </span>
    )
}
