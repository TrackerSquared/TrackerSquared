import type { ReactNode } from "react";

// The pieces of a wizard's closing summary: a small card per area, each with
// an Edit link back to its step, holding one line per thing that was set up.

// "done" is set up, "warn" is probably a mistake, "off" is simply not used.
export type SummaryItemState = "done" | "warn" | "off";

const STATE_STYLES: Record<SummaryItemState, { icon: string; className: string }> = {
    done: { icon: "✓", className: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" },
    warn: { icon: "!", className: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300" },
    off: { icon: "–", className: "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500" },
};

export function SummaryItem({ state, children }: { state: SummaryItemState; children: ReactNode }) {
    const style = STATE_STYLES[state];
    return (
        <li className="flex items-center gap-2.5 text-xs">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${style.className}`}>
                {style.icon}
            </span>
            <span className={state === "off" ? "text-slate-500 dark:text-slate-400" : "text-slate-800 dark:text-slate-200 font-medium"}>
                {children}
            </span>
        </li>
    );
}

// Leave out onEdit for an area that can't be changed from the wizard.
export function SummaryCard({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }) {
    return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-4">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">{title}</h3>
                {onEdit && (
                    <button
                        type="button"
                        onClick={onEdit}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                        Edit
                    </button>
                )}
            </div>
            <ul className="space-y-2">{children}</ul>
        </div>
    );
}
