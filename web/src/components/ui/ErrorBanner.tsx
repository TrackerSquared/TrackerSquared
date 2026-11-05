import type { ReactNode } from "react";
import { Button } from "./Button";

interface ErrorBannerProps {
    message: ReactNode;
    // The button that tries again or undoes what caused the error.
    actionLabel?: string;
    onAction?: () => void;
}

// A red box saying something failed to load, with a button to retry.
export function ErrorBanner({ message, actionLabel = "Try again", onAction }: ErrorBannerProps) {
    return (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-200 text-sm flex flex-wrap items-center justify-between gap-3">
            <span>{message}</span>
            {onAction && (
                <Button onClick={onAction}>
                    {actionLabel}
                </Button>
            )}
        </div>
    );
}
