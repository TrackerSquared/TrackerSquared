import { useEffect, useState, type ReactNode } from "react";
import { IconButton } from "../ui/Button";
import { CheckIcon } from "../ui/icons";
import type { ButtonSize } from "../ui/buttonStyles";

interface ConfirmIconButtonProps {
    icon: ReactNode;
    label: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
    // How long the armed state lasts before reverting, in ms.
    timeoutMs?: number;
    disabled?: boolean;
    // Leaves out the border, for buttons in a list or table row.
    quiet?: boolean;
    size?: ButtonSize;
}

// An icon button for destructive actions. The first click swaps the icon for a
// tick; clicking the tick confirms. It reverts if left untouched.
export function ConfirmIconButton({ icon, label, confirmLabel, onConfirm, timeoutMs = 4000, disabled, quiet = false, size = "md" }: ConfirmIconButtonProps) {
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
        <IconButton
            variant={armed ? "danger-solid" : quiet ? "danger-ghost" : "danger"}
            size={size}
            onClick={handleClick}
            onBlur={() => !busy && setArmed(false)}
            disabled={disabled}
            busy={busy}
            aria-label={armed ? confirmLabel : label}
            icon={armed ? <CheckIcon /> : icon}
        />
    );
}
