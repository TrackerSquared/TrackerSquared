import type { ReactNode } from "react";
import { Alert } from "./Alert";
import { Button } from "./Button";

interface ErrorBannerProps {
    message: ReactNode;
    // The button that tries again or undoes what caused the error.
    actionLabel?: string;
    onAction?: () => void;
}

// An error alert saying something failed, with a button to retry.
export function ErrorBanner({ message, actionLabel = "Try again", onAction }: ErrorBannerProps) {
    return (
        <Alert
            tone="error"
            action={
                onAction && (
                    <Button size="sm" onClick={onAction}>
                        {actionLabel}
                    </Button>
                )
            }
        >
            {message}
        </Alert>
    );
}
