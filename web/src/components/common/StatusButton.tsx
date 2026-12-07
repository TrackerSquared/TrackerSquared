import type { ReactNode } from "react";
import { Button } from "../ui/Button";
import { CheckIcon, XIcon } from "../ui/icons";

interface StatusButtonProps {
    label: ReactNode;
    onClick: () => void;
    busy: boolean;
    // The last outcome, shown as a success tick or danger cross until cleared.
    result: { ok: boolean; message?: string } | null;
    variant?: "primary" | "secondary";
    title?: string;
    disabled?: boolean;
}

// A button whose label never changes. A spinner appears only if the request is
// slow, and the outcome shows as a tick or a cross. Clicks are ignored while
// busy (see Button).
export function StatusButton({ label, onClick, busy, result, variant = "secondary", title, disabled }: StatusButtonProps) {
    return (
        <Button
            variant={result ? (result.ok ? "success" : "danger") : variant}
            onClick={onClick}
            busy={busy}
            disabled={disabled}
            title={result?.message ?? title}
            icon={result ? result.ok ? <CheckIcon strokeWidth={3} /> : <XIcon strokeWidth={3} /> : undefined}
        >
            {label}
        </Button>
    );
}
