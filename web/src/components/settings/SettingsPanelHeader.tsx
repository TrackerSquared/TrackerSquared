import type { ReactNode } from "react";

interface SettingsPanelHeaderProps {
    title: string;
    // One plain line about the tab. Leave it out when the title says enough.
    subtitle?: ReactNode;
    // Buttons at the right, below the title on narrow screens.
    actions?: ReactNode;
}

// The title row at the top of each Settings tab.
export function SettingsPanelHeader({ title, subtitle, actions }: SettingsPanelHeaderProps) {
    return (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">{title}</h2>
                {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
        </div>
    );
}
