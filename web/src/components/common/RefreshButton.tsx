import { IconButton } from "../ui/Button";
import type { IconButtonVariant } from "../ui/buttonStyles";
import { RefreshIcon } from "../ui/icons";

interface RefreshButtonProps {
    onClick: () => void;
    // Spins the icon and blocks clicks while the reload runs.
    busy?: boolean;
    disabled?: boolean;
    // What gets reloaded, e.g. "trackers". Finishes the tooltip.
    what: string;
    variant?: Extract<IconButtonVariant, "secondary" | "ghost">;
}

// Reloads what the app already has from its own server. It never asks the
// trackers for new data; that's syncing, which uses the cloud icon.
export function RefreshButton({ onClick, busy = false, disabled = false, what, variant = "secondary" }: RefreshButtonProps) {
    const label = `Reload ${what}`;
    return (
        <IconButton
            variant={variant}
            onClick={onClick}
            disabled={busy || disabled}
            title={`${label}. Doesn't fetch new data from trackers.`}
            aria-label={label}
            icon={<RefreshIcon className={busy ? "animate-spin text-blue-600 dark:text-blue-400" : undefined} />}
        />
    );
}
