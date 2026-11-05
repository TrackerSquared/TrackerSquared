// <PageHeader>: the top of a page. An optional Back link, the title with a
// line about the page, and the page's main actions on the right (below on
// narrow screens).
import type { ReactNode } from "react";
import { BackLink } from "../common/BackLink";

interface PageHeaderProps {
    title: ReactNode;
    subtitle?: ReactNode;
    // Shows "‹ Previous page" above the title. It only appears when there's
    // somewhere to go back to: the page this one was opened from, or the
    // route's parent.
    back?: boolean;
    actions?: ReactNode;
}

export function PageHeader({ title, subtitle, back = false, actions }: PageHeaderProps) {
    return (
        <div className="space-y-2">
            {back && <BackLink />}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">{title}</h1>
                    {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
        </div>
    );
}
