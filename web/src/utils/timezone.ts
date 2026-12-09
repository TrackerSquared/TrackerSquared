// Wall-clock times in IANA zones ("Europe/Paris"), worked out with Intl so no
// date library is needed. A wall time is "YYYY-MM-DDTHH:mm", optionally with
// ":ss", the format a datetime-local input uses.

const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
    let f = formatters.get(zone);
    if (!f) {
        f = new Intl.DateTimeFormat("en-US", {
            timeZone: zone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
        formatters.set(zone, f);
    }
    return f;
}

// The zone's wall-clock fields at an instant, as if they were UTC: the
// difference from the instant is the zone's offset there.
function wallAsUtc(ms: number, zone: string): number {
    const parts: Record<string, number> = {};
    for (const p of formatterFor(zone).formatToParts(ms)) {
        if (p.type !== "literal") parts[p.type] = Number(p.value);
    }
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

const offsetAt = (ms: number, zone: string) => wallAsUtc(ms, zone) - Math.floor(ms / 1000) * 1000;

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** True if the zone is one this browser knows. */
export function isValidTimeZone(zone: string): boolean {
    try {
        formatterFor(zone);
        return true;
    } catch {
        return false;
    }
}

/**
 * The instant a wall-clock time in a zone names. When the clocks go back the
 * time happens twice and this gives the earlier one. When they go forward it
 * doesn't happen at all, and this gives null, as it does for a malformed time.
 */
export function zonedWallTimeToInstant(wallTime: string, zone: string): Date | null {
    const m = WALL_TIME.exec(wallTime);
    if (!m) return null;
    const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
    if (Number.isNaN(asUtc)) return null;

    // The offset either side of the time covers both readings around a change.
    const candidates = [offsetAt(asUtc - DAY_MS, zone), offsetAt(asUtc + DAY_MS, zone)]
        .map((offset) => asUtc - offset)
        .filter((ms) => wallAsUtc(ms, zone) === asUtc)
        .sort((a, b) => a - b);
    return candidates.length > 0 ? new Date(candidates[0]) : null;
}

/**
 * The wall-clock time in a zone at an instant, for a datetime-local input.
 * Seconds are only included when there are some, so they aren't lost.
 */
export function instantToZonedWallTime(date: Date, zone: string): string {
    const wall = new Date(wallAsUtc(date.getTime(), zone)).toISOString();
    return wall.slice(17, 19) === "00" ? wall.slice(0, 16) : wall.slice(0, 19);
}

/** The browser's own zone. */
export function localTimeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Every zone this browser knows, UTC and the local zone included. */
export function listTimeZones(): string[] {
    const zones = new Set(Intl.supportedValuesOf("timeZone"));
    zones.add("UTC");
    zones.add(localTimeZone());
    return [...zones].sort();
}

/** RFC3339 in UTC with the fraction of a second dropped, as the server wants. */
export function toWholeSecondRFC3339(date: Date): string {
    return new Date(Math.floor(date.getTime() / 1000) * 1000).toISOString();
}
