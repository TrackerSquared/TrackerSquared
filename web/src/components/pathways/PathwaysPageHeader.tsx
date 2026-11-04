import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function BackLink({ to = "/pathways", label = "Pathways" }: { to?: string; label?: string }) {
    return (
        <Link
            to={to}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
        >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
            {label}
        </Link>
    );
}

// The top of a Pathways sub-page: a link back to the dashboard, the title
// and a line about what the page shows.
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
