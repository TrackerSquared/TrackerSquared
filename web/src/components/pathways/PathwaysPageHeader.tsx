import type { ReactNode } from "react";
import { BackLink } from "../common/BackLink";

// The top of a Pathways sub-page: a Back link (to the Pathways overview
// unless opened from elsewhere), the title and a line about what it shows.
export function PathwaysPageHeader({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
    return (
        <div className="space-y-2">
            <BackLink />
            <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">{title}</h1>
                {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
        </div>
    );
}
