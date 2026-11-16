// Shared shape for the small status tags (rank, Inactive, sources) so they line
// up when shown together. Each tag adds its own colour classes.
export const CHIP_CLASS =
    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold leading-4 ring-1 whitespace-nowrap shrink-0";

export const NEUTRAL_CHIP_COLORS =
    "bg-muted text-fg-secondary ring-line-strong";

// Problem colours: stale for out-of-date data, danger for failing. Stale is
// kept apart from the warning colour so it stands out. Keyed by a tracker's worst problem; full
// literal class names so Tailwind can find them.
export const PROBLEM_ACCENT = {
    stale: {
        bar: "bg-stale",
        fill: "bg-stale",
        icon: "text-stale-fg",
        text: "text-stale-strong",
    },
    error: {
        bar: "bg-danger",
        fill: "bg-danger",
        icon: "text-danger-fg",
        text: "text-danger-fg",
    },
} as const;
