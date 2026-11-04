// Shared shape for the small status tags (rank, Inactive, sources) so they line
// up when shown together. Each tag adds its own colour classes.
export const CHIP_CLASS =
    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold leading-4 ring-1 whitespace-nowrap shrink-0";

export const NEUTRAL_CHIP_COLORS =
    "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-slate-500/20 dark:ring-slate-600/50";

// Warning colours: yellow for stale, red for failing. Kept apart from the amber
// and emerald used for chips and metrics so a problem stands out. Keyed by a tracker's worst problem; full
// literal class names so Tailwind can find them.
export const PROBLEM_ACCENT = {
    stale: {
        bar: "bg-yellow-400",
        fill: "bg-yellow-400",
        icon: "text-yellow-500 dark:text-yellow-400",
        text: "text-yellow-700 dark:text-yellow-400",
    },
    error: {
        bar: "bg-red-600 dark:bg-red-500",
        fill: "bg-red-600 dark:bg-red-500",
        icon: "text-red-600 dark:text-red-500",
        text: "text-red-600 dark:text-red-400",
    },
} as const;
