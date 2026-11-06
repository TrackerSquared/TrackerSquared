import type { ReactNode } from "react";

interface ChartTooltipProps {
    // Header line, e.g. a date or a tracker name.
    title: ReactNode;
    // Shown at the right of the header, e.g. a percentage.
    aside?: ReactNode;
    children?: ReactNode;
}

// The dark hover card every Recharts chart uses, so tooltips look the same
// on every page. Render it from a <Tooltip content={...}> callback.
export function ChartTooltip({ title, aside, children }: ChartTooltipProps) {
    return (
        <div className="bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white px-3.5 py-2.5 rounded-xl shadow-xl border border-slate-800 dark:border-slate-700 text-xs min-w-44 space-y-1.5">
            <div className="flex items-center justify-between gap-3 font-semibold text-slate-200 border-b border-slate-800 dark:border-slate-700 pb-1.5">
                <span className="flex items-center gap-1.5 min-w-0">{title}</span>
                {aside != null && <span className="shrink-0 font-bold">{aside}</span>}
            </div>
            {children}
        </div>
    );
}

interface ChartTooltipRowProps {
    label: ReactNode;
    value: ReactNode;
    // A series colour dot before the label.
    color?: string;
}

// One "label ... value" line in a ChartTooltip.
export function ChartTooltipRow({ label, value, color }: ChartTooltipRowProps) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-slate-400 min-w-0">
                {color && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />}
                <span className="truncate">{label}</span>
            </span>
            <span className="font-bold text-slate-100 tabular-nums">{value}</span>
        </div>
    );
}
