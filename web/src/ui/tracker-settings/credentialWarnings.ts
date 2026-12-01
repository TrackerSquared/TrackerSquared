// Turns the field warnings from a credentials test into what the form shows.
import type { ResponseWarning, ResponseWarningKind } from "../../types/tracker";

export interface WarningRow {
    field: string;
    label: string;
    message: string;
}

export interface WarningSummary {
    // "info" when every field is only empty (normal for a new account),
    // "warning" when any field is missing or unparseable (likely a definition problem).
    tone: "warning" | "info";
    title: string;
    rows: WarningRow[];
}

const LABELS: Record<ResponseWarningKind, string> = {
    missing: "not in the response",
    invalid: "couldn't be parsed",
    null: "no value yet",
};

// Problems first, then empty values.
const ORDER: Record<ResponseWarningKind, number> = { missing: 0, invalid: 1, null: 2 };

const fields = (n: number) => `${n} field${n === 1 ? "" : "s"}`;

export function summariseWarnings(warnings: ResponseWarning[]): WarningSummary | null {
    if (warnings.length === 0) return null;

    const problems = warnings.filter((w) => w.kind !== "null").length;
    const rows = [...warnings]
        .sort((a, b) => ORDER[a.kind] - ORDER[b.kind])
        .map((w) => ({ field: w.field, label: LABELS[w.kind], message: w.message }));

    if (problems === 0) {
        return { tone: "info", title: `Connected. ${fields(warnings.length)} ${warnings.length === 1 ? "has" : "have"} no value yet.`, rows };
    }
    return { tone: "warning", title: `Connected, but ${fields(problems)} couldn't be read.`, rows };
}

export function successMessage(warnings: ResponseWarning[]): string {
    const base = "The tracker accepted these credentials";
    return warnings.length === 0 ? base : `${base} (${fields(warnings.length)} unreadable)`;
}
