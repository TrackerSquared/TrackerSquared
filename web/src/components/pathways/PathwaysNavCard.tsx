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
            className="group bg-surface rounded-2xl border border-line p-5 shadow-xs hover:border-accent-line transition-all flex flex-col justify-between space-y-3"
        >
            <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fg-subtle uppercase tracking-wider group-hover:text-accent-fg transition-colors">
                    {label}
                </span>
                <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent-fg flex items-center justify-center shrink-0">
                    {icon}
                </span>
            </span>
            <span className="text-xl sm:text-2xl font-black text-fg tracking-tight">
                {value ?? (
                    <svg className="w-6 h-6 text-fg-faint group-hover:text-accent-fg group-hover:translate-x-1 transition-all" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                    </svg>
                )}
            </span>
        </Link>
    );
}
