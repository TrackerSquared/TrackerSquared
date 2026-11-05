import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { useBack } from "../../hooks/useBack";

interface BackLinkProps {
    /**
     * Where to go when the page wasn't opened from another one. Defaults to
     * the route's parent; with neither, the link only shows after an in-app
     * link, which is what top-level pages want.
     */
    fallback?: string;
    className?: string;
    /**
     * Custom content, e.g. a button-styled "Back to Trackers" in an error
     * card. className then replaces the default link styling.
     */
    children?: (label: string) => ReactNode;
}

// "‹ Trackers": back to the page this one was opened from. A real link, so
// middle-click and copy-link work; a plain click pops history instead so the
// page comes back as it was left.
export function BackLink({ fallback, className = "", children }: BackLinkProps) {
    const back = useBack(fallback);
    if (!back) return null;

    const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        back.go();
    };

    if (children) {
        return (
            <Link to={back.to} onClick={onClick} className={className}>
                {children(back.label)}
            </Link>
        );
    }

    return (
        <Link
            to={back.to}
            onClick={onClick}
            className={`inline-flex items-center gap-1 max-w-full text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 ${className}`}
        >
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
            <span className="sr-only">Back to </span>
            <span className="truncate">{back.label}</span>
        </Link>
    );
}
