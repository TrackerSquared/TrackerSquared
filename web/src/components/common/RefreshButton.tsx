import { ICON_BUTTON_CLASS } from "../ui/buttonStyles";
import { REFRESH_ICON } from "../ui/sectionIcons";

interface RefreshButtonProps {
    onClick: () => void;
    // Spins the icon and blocks clicks while the reload runs.
    busy?: boolean;
    disabled?: boolean;
    // What gets reloaded, e.g. "trackers". Finishes the tooltip.
    what: string;
}

// Reloads what the app already has from its own server. It never asks the
// trackers for new data; that's syncing, which uses the cloud icon.
export function RefreshButton({ onClick, busy = false, disabled = false, what }: RefreshButtonProps) {
    const label = `Reload ${what}`;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={busy || disabled}
            title={`${label}. Doesn't fetch new data from trackers.`}
            aria-label={label}
            className={ICON_BUTTON_CLASS}
        >
            <span className={`inline-flex ${busy ? "animate-spin text-blue-600 dark:text-blue-400" : ""}`}>{REFRESH_ICON}</span>
        </button>
    );
}
