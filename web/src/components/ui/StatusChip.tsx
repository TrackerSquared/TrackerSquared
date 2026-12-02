import type { ReactNode } from "react";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "./chipStyles";

export type StatusTone = "ok" | "warn" | "error" | "accent" | "neutral";

// Full literal class names so Tailwind can find them. Warn and error use the
// same stale and danger colours as the stale and failing warnings elsewhere.
const TONES: Record<StatusTone, { chip: string; dot: string }> = {
    ok: {
        chip: "bg-success-soft text-success-strong ring-success-line",
        dot: "bg-success",
    },
    warn: {
        chip: "bg-stale-soft text-stale-strong ring-stale-line",
        dot: "bg-stale",
    },
    error: {
        chip: "bg-danger-soft text-danger-strong ring-danger-line",
        dot: "bg-danger",
    },
    // Highlights without a good/bad meaning, such as the newest release.
    accent: {
        chip: "bg-accent-soft text-accent-strong ring-accent-line",
        dot: "bg-accent",
    },
    neutral: { chip: NEUTRAL_CHIP_COLORS, dot: "bg-fg-subtle" },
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
