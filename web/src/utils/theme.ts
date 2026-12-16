import type { CSSProperties } from "react";

// The colours trackers are told apart by in charts. The values are the
// --viz-* variables in themes/tokens.css, so they are CSS var() strings: fine
// in a style or an SVG stroke or fill, but not something to do maths on.
export const TRACKER_PALETTE = [
    "var(--viz-1)",
    "var(--viz-2)",
    "var(--viz-3)",
    "var(--viz-4)",
    "var(--viz-5)",
    "var(--viz-6)",
    "var(--viz-7)",
    "var(--viz-8)",
    "var(--viz-9)",
    "var(--viz-10)",
    "var(--viz-11)",
    "var(--viz-12)",
] as const;

// Colours for things that are neither a metric nor a tracker, from
// themes/tokens.css. Each also has a class: tone-rank, tone-milestone…
export const RANK_COLOR = "var(--rank)"; // user groups and pinned targets
export const MILESTONE_COLOR = "var(--milestone)";
export const PERK_COLOR = "var(--perk)"; // group perks, such as permanent freeleech
export const PROWLARR_COLOR = "var(--prowlarr)";

// For an element coloured by its data (a metric, a tracker) rather than by a
// role: sets --tone so bg-tone, text-tone-fg, bg-tone-soft and ring-tone-line
// work on it and inside it.
export function toneStyle(color: string): CSSProperties {
    return { "--tone": color } as CSSProperties;
}

export function getTrackerColor(index: number): string {
    return TRACKER_PALETTE[Math.abs(index) % TRACKER_PALETTE.length];
}

// Each tracker's chart colour, the same on every Analytics tab: active
// trackers in list order take the palette first, inactive ones follow.
export function trackerColors(trackers: readonly { slug: string; is_active: boolean }[]): Map<string, string> {
    const ordered = [...trackers.filter((t) => t.is_active), ...trackers.filter((t) => !t.is_active)];
    return new Map(ordered.map((t, i) => [t.slug, getTrackerColor(i)]));
}
