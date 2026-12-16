import type { ReactNode } from "react";
import type { JoinMethod } from "../../types/tracker";
import { InviteForumsIcon } from "./ProgressionIcons";

// Recruitment uses the invite forums icon, as recruitment threads live there.
const METHOD_ICONS: Record<Exclude<JoinMethod, "recruitment">, ReactNode> = {
    invite: (
        <>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 7l9 6 9-6" />
        </>
    ),
    interview: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
    open_signup: (
        <>
            <path d="M13 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" />
            <path d="M4 12h11" />
            <path d="M11 8l4 4-4 4" />
        </>
    ),
    other: (
        <>
            <circle cx="6" cy="12" r="1.2" />
            <circle cx="12" cy="12" r="1.2" />
            <circle cx="18" cy="12" r="1.2" />
        </>
    ),
};

export function JoinMethodIcon({ method, className }: { method: JoinMethod; className: string }) {
    if (method === "recruitment") return <InviteForumsIcon className={className} strokeWidth={2} />;
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            {METHOD_ICONS[method]}
        </svg>
    );
}
