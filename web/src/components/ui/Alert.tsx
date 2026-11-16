// <Alert>: the app's coloured message box, for errors, warnings, notes and
// confirmations shown inside a page, card or drawer. Toasts are for messages
// that shouldn't take up space.
import type { ReactNode } from "react";
import { XIcon } from "./icons";

export type AlertTone = "error" | "warning" | "info" | "success";

const TONES: Record<AlertTone, string> = {
    error: "bg-danger-soft border-danger-line text-danger-strong",
    warning: "bg-warning-soft border-warning-line text-warning-strong",
    info: "bg-accent-soft border-accent-line text-accent-strong",
    success: "bg-success-soft border-success-line text-success-strong",
};

interface AlertProps {
    tone: AlertTone;
    // A bold first line, for when the message needs a heading.
    title?: ReactNode;
    children?: ReactNode;
    icon?: ReactNode;
    // Buttons on the right, such as Retry. Wrap below the text on narrow screens.
    action?: ReactNode;
    // Shows a ✕ that hides the alert.
    onDismiss?: () => void;
    className?: string;
}

export function Alert({ tone, title, children, icon, action, onDismiss, className = "" }: AlertProps) {
    return (
        <div
            role={tone === "error" ? "alert" : "status"}
            className={`flex items-start gap-3 p-4 rounded-xl border text-sm ${TONES[tone]} ${className}`}
        >
            {icon && <span className="shrink-0 mt-0.5 [&>svg]:w-4 [&>svg]:h-4">{icon}</span>}
            <div className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex-1 min-w-48 leading-relaxed">
                    {title && <p className="font-semibold">{title}</p>}
                    {children}
                </div>
                {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
            </div>
            {onDismiss && (
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Dismiss"
                    title="Dismiss"
                    className="shrink-0 -m-1 p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer transition"
                >
                    <XIcon />
                </button>
            )}
        </div>
    );
}
