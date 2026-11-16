import type { ReactNode } from "react";

// The pieces of a wizard's closing summary: a small card per area, each with
// an Edit link back to its step, holding one line per thing that was set up.

// "done" is set up, "warn" is probably a mistake, "off" is simply not used.
export type SummaryItemState = "done" | "warn" | "off";

const STATE_STYLES: Record<SummaryItemState, { icon: string; className: string }> = {
    done: { icon: "✓", className: "bg-success-soft text-success-strong" },
    warn: { icon: "!", className: "bg-warning-soft text-warning-strong" },
    off: { icon: "–", className: "bg-muted text-fg-subtle" },
};

export function SummaryItem({ state, children }: { state: SummaryItemState; children: ReactNode }) {
    const style = STATE_STYLES[state];
    return (
        <li className="flex items-center gap-2.5 text-xs">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${style.className}`}>
                {style.icon}
            </span>
            <span className={state === "off" ? "text-fg-muted" : "text-fg font-medium"}>
                {children}
            </span>
        </li>
    );
}

// Leave out onEdit for an area that can't be changed from the wizard.
export function SummaryCard({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }) {
    return (
        <div className="rounded-xl border border-line bg-well p-4">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-fg-secondary">{title}</h3>
                {onEdit && (
                    <button
                        type="button"
                        onClick={onEdit}
                        className="text-xs font-semibold text-accent-fg hover:underline cursor-pointer"
                    >
                        Edit
                    </button>
                )}
            </div>
            <ul className="space-y-2">{children}</ul>
        </div>
    );
}
