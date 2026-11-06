import type { ReactNode } from "react";

interface SettingRowProps {
    label: ReactNode;
    help?: ReactNode;
    // A small example of the current value, shown before the control.
    preview?: ReactNode;
    // Save state or a Reset link, shown after the control.
    status?: ReactNode;
    // A message under the row, e.g. why a value wasn't saved.
    error?: ReactNode;
    // The control itself.
    children: ReactNode;
}

// One setting: what it is on the left, the control on the right (below on
// narrow screens). Put rows in a `divide-y` list so they're separated.
export function SettingRow({ label, help, preview, status, error, children }: SettingRowProps) {
    return (
        <div className="py-4 first:pt-0 last:pb-0 space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 sm:max-w-md">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</div>
                    {help && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{help}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {preview && (
                        <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">{preview}</span>
                    )}
                    {children}
                    {status}
                </div>
            </div>
            {error && <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 sm:text-right">{error}</p>}
        </div>
    );
}

// The list a group of SettingRows sits in.
export function SettingRows({ children }: { children: ReactNode }) {
    return <div className="divide-y divide-slate-100 dark:divide-slate-800">{children}</div>;
}
