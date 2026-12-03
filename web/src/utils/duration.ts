// Durations in seconds: split into an amount and a unit for editing, or read
// from a typed length.

export type DurationUnit = "minutes" | "hours" | "days";

export const UNIT_SECONDS: Record<DurationUnit, number> = {
    minutes: 60,
    hours: 3600,
    days: 86400,
};

// Picks the largest unit that represents the value exactly, so 7200 shows as
// "2 hours" rather than "120 minutes".
export function splitSeconds(seconds: number): { amount: string; unit: DurationUnit } {
    for (const unit of ["days", "hours", "minutes"] as DurationUnit[]) {
        if (seconds > 0 && seconds % UNIT_SECONDS[unit] === 0) {
            return { amount: String(seconds / UNIT_SECONDS[unit]), unit };
        }
    }
    return { amount: String(Math.max(1, Math.round(seconds / 60))), unit: "minutes" };
}

const SHORT_UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 7 * 86400 };

// Writes a length exactly, largest unit first: "2d", "1d 12h", "1h 1m 5s".
// formatLength and parseDuration round-trip.
export function formatLength(seconds: number): string {
    let rest = Math.max(0, Math.round(seconds));
    const parts: string[] = [];
    for (const [unit, size] of [["d", 86400], ["h", 3600], ["m", 60], ["s", 1]] as const) {
        const n = Math.floor(rest / size);
        rest -= n * size;
        if (n > 0) parts.push(`${n}${unit}`);
    }
    return parts.join(" ") || "0s";
}

// Reads a typed length like "36h", "2d 6h", "1.5d" or "90m" (w, d, h, m, s).
// Returns seconds, or null if it isn't one or comes to zero.
export function parseDuration(text: string): number | null {
    const parts = text.trim().toLowerCase().split(/\s+/);
    let total = 0;
    for (const part of parts) {
        const match = /^(\d+(?:\.\d+)?)([wdhms])$/.exec(part);
        if (!match) return null;
        total += Number(match[1]) * SHORT_UNIT_SECONDS[match[2]];
    }
    const seconds = Math.round(total);
    return seconds > 0 ? seconds : null;
}
