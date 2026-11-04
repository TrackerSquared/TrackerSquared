import { useEffect, useState, type ReactNode } from "react";

interface ConfirmIconButtonProps {
    icon: ReactNode;
    label: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
    // How long the armed state lasts before reverting, in ms.
    timeoutMs?: number;
    disabled?: boolean;
}

// An icon button for destructive actions. The first click swaps the icon for a
// tick; clicking the tick confirms. It reverts if left untouched.
export function ConfirmIconButton({ icon, label, confirmLabel, onConfirm, timeoutMs = 4000, disabled }: ConfirmIconButtonProps) {
    const [armed, setArmed] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!armed) return;
        const timer = setTimeout(() => setArmed(false), timeoutMs);
        return () => clearTimeout(timer);
    }, [armed, timeoutMs]);

    const handleClick = async () => {
        if (!armed) {
            setArmed(true);
            return;
        }
        setBusy(true);
        try {
            await onConfirm();
        } finally {
            setBusy(false);
            setArmed(false);
        }
    };

    return (
        <button
            type="button"
            onClick={handleClick}
            onBlur={() => !busy && setArmed(false)}
            disabled={disabled || busy}
            aria-label={armed ? confirmLabel : label}
            title={armed ? confirmLabel : label}
            className={`w-9 h-9 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                armed
                    ? "bg-rose-600 border-rose-600 text-white hover:bg-rose-700 shadow-xs"
                    : "border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-900"
            }`}
        >
            {busy ? (
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden>
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
            ) : armed ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
            ) : (
                icon
            )}
        </button>
    );
}
