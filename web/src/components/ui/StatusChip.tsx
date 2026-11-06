import type { ReactNode } from "react";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "./chipStyles";

export type StatusTone = "ok" | "warn" | "error" | "neutral";

// Full literal class names so Tailwind can find them. Warn and error use the
// same yellow and red as the stale and failing warnings elsewhere.
const TONES: Record<StatusTone, { chip: string; dot: string }> = {
    ok: {
        chip: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-emerald-600/20 dark:ring-emerald-500/30",
        dot: "bg-emerald-500",
    },
    warn: {
        chip: "bg-yellow-50 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300 ring-yellow-600/25 dark:ring-yellow-500/30",
        dot: "bg-yellow-500",
    },
    error: {
        chip: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 ring-red-600/20 dark:ring-red-500/30",
        dot: "bg-red-500",
    },
    neutral: { chip: NEUTRAL_CHIP_COLORS, dot: "bg-slate-400" },
};

// A small state tag such as "Connected" or "Not installed".
export function StatusChip({ tone, children, title, dot = true }: { tone: StatusTone; children: ReactNode; title?: string; dot?: boolean }) {
    const t = TONES[tone];
    return (
        <span className={`${CHIP_CLASS} ${t.chip}`} title={title}>
            {dot && <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />}
            {children}
        </span>
    );
}
