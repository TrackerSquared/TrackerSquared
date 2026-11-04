import type { ReactNode } from "react";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";

interface StatusButtonProps {
    label: ReactNode;
    onClick: () => void;
    busy: boolean;
    // The last outcome, shown as a green tick or red cross until cleared.
    result: { ok: boolean; message?: string } | null;
    variant?: "primary" | "secondary";
    title?: string;
}

// Every state has a border so switching between them never changes the size.
const BASE = "inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs rounded-xl border transition cursor-pointer";

const LOOKS = {
    primary: "font-bold text-white bg-blue-600 border-transparent hover:bg-blue-700 active:bg-blue-800 shadow-xs",
    secondary:
        "font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700",
    ok: "font-bold text-white bg-emerald-600 border-transparent hover:bg-emerald-700 shadow-xs",
    failed: "font-bold text-white bg-rose-600 border-transparent hover:bg-rose-700 shadow-xs",
};

// A button whose label never changes. A spinner appears only if the request is
// slow (see useDelayedFlag), and the outcome shows as a tick or a cross. It
// isn't disabled while busy, since the dimming flashed on fast requests; the
// caller ignores clicks while busy instead.
export function StatusButton({ label, onClick, busy, result, variant = "secondary", title }: StatusButtonProps) {
    const showSpinner = useDelayedFlag(busy);
    const look = result ? LOOKS[result.ok ? "ok" : "failed"] : LOOKS[variant];

    return (
        <button
            type="button"
            onClick={onClick}
            aria-busy={busy}
            title={result?.message ?? title}
            className={`${BASE} ${look}`}
        >
            {showSpinner ? (
                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden>
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
            ) : result ? (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-hidden>
                    {result.ok ? (
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    ) : (
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    )}
                </svg>
            ) : null}
            {label}
        </button>
    );
}
