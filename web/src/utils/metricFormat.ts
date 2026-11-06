import type { HistoryUnit } from "../components/tracker/historyMetrics";
import type { UnitSystemOption } from "../types/settings";
import { bytesToString, formatShortDuration } from "./format.ts";

function compact(val: number): string {
    const abs = Math.abs(val);
    if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
    return Number.isInteger(val) ? val.toString() : val.toFixed(1);
}

function signedBytes(val: number, unitSystem?: UnitSystemOption): string {
    return val >= 0 ? bytesToString(val, unitSystem) : `-${bytesToString(Math.abs(val), unitSystem)}`;
}

// A chart value as an axis shows it: short.
export function formatUnitTick(unit: HistoryUnit, val: number, unitSystem?: UnitSystemOption): string {
    switch (unit) {
        case "bytes":
            return signedBytes(val, unitSystem);
        case "ratio":
            return `${val.toFixed(1)}x`;
        case "duration":
            return formatShortDuration(Math.abs(val));
        default:
            return compact(val);
    }
}

// A chart value as a tooltip shows it: in full. `signed` puts a + on
// increases, for changes.
export function formatUnitValue(unit: HistoryUnit, val: number, unitSystem?: UnitSystemOption, signed = false): string {
    const plus = signed && val > 0 ? "+" : "";
    switch (unit) {
        case "bytes":
            return plus + signedBytes(val, unitSystem);
        case "ratio":
            return plus + val.toFixed(2);
        case "duration":
            return (val < 0 ? "-" : plus) + formatShortDuration(Math.abs(val));
        default:
            return plus + val.toLocaleString();
    }
}
