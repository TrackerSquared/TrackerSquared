import { threadState, type RouteStatus } from "../../utils/pathwayRequirements";

// How an invite's status shows wherever invites are listed: an icon at the
// right of the row for your progress, and a short note for the thread.

const ICONS: Record<"ready" | "manual" | "blocked", { label: string; className: string; path: string }> = {
    ready: {
        label: "Ready to apply",
        className: "text-emerald-600 dark:text-emerald-400",
        path: "M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    },
    manual: {
        label: "Only manual checks left",
        className: "text-sky-600 dark:text-sky-400",
        path: "M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    },
    blocked: {
        label: "Some requirements can't be checked",
        className: "text-amber-500 dark:text-amber-400",
        path: "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z",
    },
};

/**
 * Your progress on an invite, at the right of its row: a tick when ready, an
 * eye when only manual checks are left, a warning when something can't be
 * checked, or how many things are left. Renders nothing without progress, so
 * the caller can show the cost instead.
 */
export function RouteStatusIcon({ status, outstanding, size = "md" }: { status: RouteStatus; outstanding?: number; size?: "sm" | "md" }) {
    if (status === "unknown") return null;
    if (status === "in_progress") {
        return (
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {outstanding ? `${outstanding} left` : "In progress"}
            </span>
        );
    }
    const icon = ICONS[status];
    return (
        <svg
            className={`${size === "sm" ? "w-4 h-4" : "w-5 h-5"} shrink-0 ${icon.className}`}
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
            role="img"
            aria-label={icon.label}
        >
            <title>{icon.label}</title>
            <path strokeLinecap="round" strokeLinejoin="round" d={icon.path} />
        </svg>
    );
}

const THREAD_NOTES = {
    limited: { text: "Limited", className: "text-amber-600 dark:text-amber-400", title: "The thread is only taking some applications" },
    closed: { text: "Thread closed", className: "text-rose-600 dark:text-rose-400", title: "The thread isn't taking applications" },
    unknown: { text: "Thread status unknown", className: "text-slate-400 dark:text-slate-500", title: "The dataset doesn't say whether the thread is open" },
};

// A note for an invite thread that isn't plainly open. Nothing when it is.
export function ThreadNote({ active }: { active: string }) {
    const state = threadState(active);
    if (state === "open") return null;
    const note = THREAD_NOTES[state];
    return (
        <span className={`font-semibold whitespace-nowrap ${note.className}`} title={note.title}>
            {note.text}
        </span>
    );
}

