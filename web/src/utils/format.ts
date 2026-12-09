import {
    type UnitSystemOption,
    type TimeFormatOption,
    loadUserSettings,
} from "../types/settings.ts";

export function bytesToString(bytes: number, unitSystem?: UnitSystemOption): string {
    if (!Number.isFinite(bytes) || bytes === 0) return "0 B";
    const activeUnit = unitSystem || loadUserSettings().unitSystem || "binary";
    const sign = bytes < 0 ? "-" : "";
    const abs = Math.abs(bytes);

    if (activeUnit === "decimal") {
        const units = ["B", "KB", "MB", "GB", "TB", "PB"];
        const exponent = Math.min(
            Math.floor(Math.log(abs) / Math.log(1000)),
            units.length - 1
        );
        const value = abs / Math.pow(1000, exponent);
        const formatted = exponent === 0 ? value.toFixed(0) : value.toFixed(2);
        return `${sign}${formatted} ${units[exponent]}`;
    }

    const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
    const exponent = Math.min(
        Math.floor(Math.log(abs) / Math.log(1024)),
        units.length - 1
    );
    const value = abs / Math.pow(1024, exponent);
    const formatted = exponent === 0 ? value.toFixed(0) : value.toFixed(2);
    return `${sign}${formatted} ${units[exponent]}`;
}

export function formatDeltaBytes(
    delta: number | null | undefined,
    unitSystem?: UnitSystemOption
): { text: string; isPositive: boolean; isNegative: boolean; isZero: boolean } {
    if (delta == null || !Number.isFinite(delta)) {
        return { text: "—", isPositive: false, isNegative: false, isZero: true };
    }
    if (delta === 0) {
        return { text: "0 B", isPositive: false, isNegative: false, isZero: true };
    }
    if (delta > 0) {
        return { text: `+${bytesToString(delta, unitSystem)}`, isPositive: true, isNegative: false, isZero: false };
    }
    return { text: `-${bytesToString(Math.abs(delta), unitSystem)}`, isPositive: false, isNegative: true, isZero: false };
}

export function formatDeltaNumber(delta: number | null | undefined): { text: string; isPositive: boolean; isNegative: boolean; isZero: boolean } {
    if (delta == null || !Number.isFinite(delta)) {
        return { text: "—", isPositive: false, isNegative: false, isZero: true };
    }
    if (delta === 0) {
        return { text: "0", isPositive: false, isNegative: false, isZero: true };
    }
    if (delta > 0) {
        return { text: `+${delta.toLocaleString()}`, isPositive: true, isNegative: false, isZero: false };
    }
    return { text: `-${Math.abs(delta).toLocaleString()}`, isPositive: false, isNegative: true, isZero: false };
}

export function formatDate(date: Date | string | undefined, includeTime: boolean = false): string {
    if (!date) return "—";
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "—";
    
    if (includeTime) {
        return d.toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    }
    
    return d.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

// The largest unit plus the next one down, e.g. "2d 5h". The second unit is
// dropped when it's zero.
export function twoUnitAge(minutes: number): string {
    const day = 24 * 60;
    const units: [string, number][] = [
        ["y", 365 * day],
        ["mo", (365 * day) / 12],
        ["w", 7 * day],
        ["d", day],
        ["h", 60],
        ["m", 1],
    ];
    for (let i = 0; i < units.length - 1; i++) {
        const [label, size] = units[i];
        if (minutes < size) continue;
        const [nextLabel, nextSize] = units[i + 1];
        const rest = Math.floor((minutes % size) / nextSize);
        return `${Math.floor(minutes / size)}${label}${rest > 0 ? ` ${rest}${nextLabel}` : ""}`;
    }
    return `${minutes}m`;
}

// precise shows two units ("2d 5h ago") instead of one ("2d ago").
export function formatRelativeTime(date: Date | string | undefined, precise = false): string {
    if (!date) return "Never";
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "—";

    const now = Date.now();
    const diffMs = now - d.getTime();

    // Future dates
    if (diffMs < 0) {
        const futureMs = Math.abs(diffMs);
        const futureSeconds = Math.floor(futureMs / 1000);
        if (futureSeconds < 60) return "in a moment";
        const futureMinutes = Math.floor(futureSeconds / 60);
        if (precise) return `in ${twoUnitAge(futureMinutes)}`;
        if (futureMinutes < 60) return `in ${futureMinutes}m`;
        const futureHours = Math.floor(futureMinutes / 60);
        if (futureHours < 24) return `in ${futureHours}h`;
        const futureDays = Math.floor(futureHours / 24);
        return `in ${futureDays}d`;
    }

    const diffSeconds = Math.floor(diffMs / 1000);
    if (diffSeconds < 60) return "Just now";

    const diffMinutes = Math.floor(diffSeconds / 60);
    if (precise) return `${twoUnitAge(diffMinutes)} ago`;

    if (diffMinutes < 60) return `${diffMinutes}m ago`;

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;

    const diffWeeks = Math.floor(diffDays / 7);
    if (diffWeeks < 4) return `${diffWeeks}w ago`;

    return formatDate(d);
}

export function formatTimestamp(
    date: Date | string | undefined,
    timeFormat?: TimeFormatOption,
    includeTime: boolean = true
): string {
    if (!date) return "—";
    const activeFormat = timeFormat || loadUserSettings().timeFormat || "relative";
    if (activeFormat === "absolute") {
        return formatDate(date, includeTime);
    }
    return formatRelativeTime(date);
}

export function getTimestampTooltip(
    date: Date | string | undefined,
    timeFormat?: TimeFormatOption
): string | undefined {
    if (!date) return undefined;
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return undefined;

    const activeFormat = timeFormat || loadUserSettings().timeFormat || "relative";
    if (activeFormat === "relative") {
        return formatDate(d, true);
    }
    return formatRelativeTime(d);
}

export function formatBuffer(bytes: number | null | undefined, unitSystem?: UnitSystemOption): string {
    if (bytes == null || !Number.isFinite(bytes)) return "—";
    if (bytes === 0) return "0 B";
    return bytes > 0 ? `+${bytesToString(bytes, unitSystem)}` : `-${bytesToString(Math.abs(bytes), unitSystem)}`;
}

export function formatRatio(
    upload: number | null | undefined,
    download: number | null | undefined
): { ratio: number; text: string } {
    if (upload == null || download == null || !Number.isFinite(upload) || !Number.isFinite(download)) {
        return { ratio: 0, text: "—" };
    }
    if (download === 0) {
        if (upload > 0) return { ratio: Infinity, text: "∞" };
        return { ratio: 0, text: "0.00" };
    }
    const ratio = upload / download;
    return { ratio, text: ratio.toFixed(2) };
}

export function formatDeltaRatio(delta: number | null | undefined): { text: string; isPositive: boolean; isNegative: boolean; isZero: boolean } {
    if (delta == null || !Number.isFinite(delta)) {
        return { text: "—", isPositive: false, isNegative: false, isZero: true }
    }
    if (delta === 0) {
        return { text: "±0.00", isPositive: false, isNegative: false, isZero: true }
    }
    if (delta > 0) {
        return { text: `+${delta.toFixed(2)}`, isPositive: true, isNegative: false, isZero: false }
    }
    return { text: delta.toFixed(2), isPositive: false, isNegative: true, isZero: false }
}

function pad2(n: number): string {
    return n.toString().padStart(2, "0")
}

export function parseUtcBackendDateTime(input: string): Date {
    const trimmed = input.trim()
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
    if (match) {
        const [, y, m, d, h, min, s] = match
        return new Date(
            Date.UTC(
                parseInt(y, 10),
                parseInt(m, 10) - 1,
                parseInt(d, 10),
                parseInt(h, 10),
                parseInt(min, 10),
                s ? parseInt(s, 10) : 0
            )
        )
    }
    return new Date(trimmed)
}

export function toBackendDateTime(input: Date | string): string {
    if (!input) return ""
    let d: Date
    if (typeof input === "string") {
        const trimmed = input.trim()
        const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
        if (match) {
            const [, y, m, day, h, min, s] = match
            // Parse local datetime input as local time
            d = new Date(
                parseInt(y, 10),
                parseInt(m, 10) - 1,
                parseInt(day, 10),
                parseInt(h, 10),
                parseInt(min, 10),
                s ? parseInt(s, 10) : 0
            )
        } else {
            d = new Date(trimmed)
        }
    } else {
        d = input
    }
    if (isNaN(d.getTime())) return typeof input === "string" ? input : ""
    // Format strictly in RFC3339 UTC for backend
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}Z`
}

export function toLocalDatetimeInput(input: Date | string): string {
    if (!input) return ""
    const d = typeof input === "string" ? parseUtcBackendDateTime(input) : input
    if (isNaN(d.getTime())) return ""
    // Format in user's local timezone for <input type="datetime-local">
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatTriggerTime(input: Date | string | undefined): string {
    if (!input) return "—"
    const d = typeof input === "string" ? parseUtcBackendDateTime(input) : input
    if (isNaN(d.getTime())) return typeof input === "string" ? input : "—"
    return formatDate(d, true)
}

export function formatDuration(seconds: number | null | undefined): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—"
    if (seconds === 0) return "0s"

    const s = Math.floor(seconds)
    const minute = 60
    const hour = 3600
    const day = 86400
    const month = 30 * day
    const year = 365 * day

    const parts: string[] = []

    const years = Math.floor(s / year)
    let remainder = s % year

    const months = Math.floor(remainder / month)
    remainder %= month

    const days = Math.floor(remainder / day)
    remainder %= day

    const hours = Math.floor(remainder / hour)
    remainder %= hour

    const minutes = Math.floor(remainder / minute)
    const secs = remainder % minute

    if (years > 0) parts.push(`${years}y`)
    if (months > 0) parts.push(`${months}mo`)
    if (days > 0) parts.push(`${days}d`)
    if (hours > 0) parts.push(`${hours}h`)
    if (minutes > 0) parts.push(`${minutes}m`)
    if (secs > 0 && parts.length === 0) parts.push(`${secs}s`)

    return parts.slice(0, 2).join(" ") || "0s"
}

export function formatDetailedDuration(seconds: number | null | undefined): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—"
    if (seconds === 0) return "0 seconds"

    const s = Math.floor(seconds)
    const minute = 60
    const hour = 3600
    const day = 86400
    const month = 30 * day
    const year = 365 * day

    const parts: string[] = []

    const years = Math.floor(s / year)
    let remainder = s % year

    const months = Math.floor(remainder / month)
    remainder %= month

    const days = Math.floor(remainder / day)
    remainder %= day

    const hours = Math.floor(remainder / hour)
    remainder %= hour

    const minutes = Math.floor(remainder / minute)
    const secs = remainder % minute

    if (years > 0) parts.push(`${years} ${years === 1 ? "year" : "years"}`)
    if (months > 0) parts.push(`${months} ${months === 1 ? "month" : "months"}`)
    if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`)
    if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
    if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
    if (secs > 0) parts.push(`${secs} ${secs === 1 ? "second" : "seconds"}`);
    return parts.slice(0, 2).join(", ") || "0 seconds";
}

// `decimals` sets the rounding, e.g. 0 for "4M" rather than "3.9M".
export function formatShortDuration(seconds: number | null | undefined, decimals = 1): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
    if (seconds === 0) return "0s";

    const s = Math.round(seconds);
    const round = (n: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;
    const minute = 60;
    const hour = 3600;
    const day = 86400;
    const month = 30 * day;
    const year = 365 * day;

    // Check years (roughly >= 345 days)
    if (s >= 345 * day) {
        const y = round(s / year);
        return `${y}Y`;
    }

    // Check months (roughly >= 27 days)
    if (s >= 27 * day) {
        if (Math.round(s / day) === 28) {
            return "4W";
        }
        const m = round(s / month);
        return `${m}M`;
    }

    // Check weeks (>= 7 days)
    if (s >= 7 * day) {
        const totalDays = Math.round(s / day);
        if (totalDays % 7 === 0) {
            return `${totalDays / 7}W`;
        }
        if (totalDays < 14) {
            return `${totalDays}D`;
        }
        const w = round(s / (7 * day));
        return `${w}W`;
    }

    // Check days (>= 1 day)
    if (s >= day) {
        const d = round(s / day);
        return `${d}D`;
    }

    // Check hours (>= 1 hour)
    if (s >= hour) {
        const h = round(s / hour);
        return `${h}H`;
    }

    // Check minutes (>= 1 minute)
    if (s >= minute) {
        const mins = Math.round(s / minute);
        return `${mins}m`;
    }

    return `${s}s`;
}

export function formatDeltaDuration(
    delta: number | null | undefined
): { text: string; isPositive: boolean; isNegative: boolean; isZero: boolean } {
    if (delta == null || !Number.isFinite(delta)) {
        return { text: "—", isPositive: false, isNegative: false, isZero: true }
    }
    if (delta === 0) {
        return { text: "±0s", isPositive: false, isNegative: false, isZero: true }
    }
    if (delta > 0) {
        return { text: `+${formatDuration(delta)}`, isPositive: true, isNegative: false, isZero: false }
    }
    return { text: `-${formatDuration(Math.abs(delta))}`, isPositive: false, isNegative: true, isZero: false }
}



