/**
 * Color palette and theme tokens for Tracker² visualization and charts.
 */
export const TRACKER_PALETTE = [
    "#2563eb", // blue-600
    "#10b981", // emerald-500
    "#8b5cf6", // violet-500
    "#f59e0b", // amber-500
    "#06b6d4", // cyan-500
    "#ec4899", // pink-500
    "#f97316", // orange-500
    "#14b8a6", // teal-500
    "#6366f1", // indigo-500
    "#84cc16", // lime-500
    "#e11d48", // rose-600
    "#a855f7", // purple-500
] as const;

export function getTrackerColor(index: number): string {
    return TRACKER_PALETTE[Math.abs(index) % TRACKER_PALETTE.length];
}

// Each tracker's chart colour, the same on every Analytics tab: active
// trackers in list order take the palette first, inactive ones follow.
export function trackerColors(trackers: readonly { id: number; is_active: boolean }[]): Map<number, string> {
    const ordered = [...trackers.filter((t) => t.is_active), ...trackers.filter((t) => !t.is_active)];
    return new Map(ordered.map((t, i) => [t.id, getTrackerColor(i)]));
}
