import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface PathwaysNavCardProps {
    to: string;
    icon: ReactNode;
    label: string;
    // The big figure, e.g. how many trackers are joinable. Without one the
    // tile shows an arrow.
    value?: ReactNode;
}

// A stat tile on the Pathways dashboard that leads to one of its pages,
// styled like the Dashboard's summary cards.
export function PathwaysNavCard({ to, icon, label, value }: PathwaysNavCardProps) {
    return (
        <Link
            to={to}
            className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-blue-300 dark:hover:border-blue-800 transition-all flex flex-col justify-between space-y-3"
        >
            <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {label}
                </span>
                <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    {icon}
                </span>
            </span>
            <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {value ?? (
                    <svg className="w-6 h-6 text-slate-300 dark:text-slate-600 group-hover:text-blue-500 group-hover:translate-x-1 transition-all" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                    </svg>
                )}
            </span>
        </Link>
    );
}
