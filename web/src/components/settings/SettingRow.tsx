import type { ReactNode } from "react";

interface SettingRowProps {
    label: ReactNode;
    help?: ReactNode;
    // A small example of the current value, shown before the control.
    preview?: ReactNode;
    // The control itself.
    children: ReactNode;
}

// One setting: what it is on the left, the control on the right (below on
// narrow screens). Put rows in a `divide-y` list so they're separated.
export function SettingRow({ label, help, preview, children }: SettingRowProps) {
    return (
        <div className="py-4 first:pt-0 last:pb-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 sm:max-w-md">
                    <div className="text-sm font-semibold text-fg">{label}</div>
                    {help && <p className="text-xs text-fg-muted mt-0.5">{help}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {preview && (
                        <span className="text-xs font-semibold tabular-nums text-fg-muted">{preview}</span>
                    )}
                    {children}
                </div>
            </div>
        </div>
    );
}

// The list a group of SettingRows sits in.
export function SettingRows({ children }: { children: ReactNode }) {
    return <div className="divide-y divide-line-subtle">{children}</div>;
}
