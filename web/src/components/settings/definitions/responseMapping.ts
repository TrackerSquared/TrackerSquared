// Picking a value in a step's API response to fill one of the step's fields:
// what can be filled, what each already reads, and how the step changes.
import { RESPONSE_FIELDS, formatByteSize, type ResponseFieldKey, type StepFormState } from "./definitionTypes.ts";
import { formatLength } from "../../../utils/duration.ts";
import { TRACKER_EVENT_KINDS, newCustomMetricRowId, type CustomMetricDefFormItem } from "../../../utils/definitions.ts";
import { TRACKER_EVENT_KIND_LABELS, type TrackerEventKind } from "../../../types/trackerEvents.ts";
import type { PreviewProcessStep } from "../../../types/definitionPreview.ts";

export type MapTarget =
    | { kind: "field"; key: ResponseFieldKey }
    // A declared custom metric: the step's row for it, or a new row.
    | { kind: "custom"; metricKey: string }
    | { kind: "event"; eventKind: TrackerEventKind; part: "active" | "endsAt" }
    | { kind: "export"; name: string }
    | { kind: "newExport" };

export interface TargetOption {
    target: MapTarget;
    group: "Fields" | "Custom metrics" | "Events" | "Exports";
    label: string;
    // The paths it reads now, in the order the form lists them.
    paths: string[];
    // The server adds up several paths for this one, so a value can be added
    // to it rather than replacing what's there.
    summable: boolean;
}

// The fields the server sums when given several paths (bytes, ints, floats).
// The rest read one value.
const SUMMED_FIELDS = new Set<ResponseFieldKey>([
    "uploaded",
    "downloaded",
    "bonus_points",
    "seeding",
    "seedsize",
    "uploads",
    "snatched",
    "tokens",
    "required_ratio",
]);

// The form keeps several paths as one comma-separated text.
export function splitPaths(text: string): string[] {
    return text
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
}

function customLabel(key: string, customMetrics: CustomMetricDefFormItem[]): string {
    const def = customMetrics.find((m) => m.key.trim() === key);
    return def?.name.trim() || key;
}

// Everything a value in this step's response can fill, grouped for a menu.
export function targetOptions(step: StepFormState, customMetrics: CustomMetricDefFormItem[]): TargetOption[] {
    const options: TargetOption[] = RESPONSE_FIELDS.map((field) => ({
        target: { kind: "field", key: field.key },
        group: "Fields",
        label: field.label,
        paths: splitPaths(String(step.response[field.key]?.path ?? "")),
        summable: SUMMED_FIELDS.has(field.key),
    }));

    const declared = customMetrics.map((m) => m.key.trim()).filter(Boolean);
    const readByStep = step.response.custom.map((c) => c.key).filter(Boolean);
    for (const key of [...new Set([...declared, ...readByStep])]) {
        const row = step.response.custom.find((c) => c.key === key);
        options.push({
            target: { kind: "custom", metricKey: key },
            group: "Custom metrics",
            label: customLabel(key, customMetrics),
            paths: splitPaths(row?.path ?? ""),
            summable: true,
        });
    }

    for (const kind of TRACKER_EVENT_KINDS) {
        const item = step.response.tracker_events[kind];
        const on = item.enabled;
        options.push(
            {
                target: { kind: "event", eventKind: kind, part: "active" },
                group: "Events",
                label: `${TRACKER_EVENT_KIND_LABELS[kind]}: running?`,
                paths: on ? splitPaths(item.activePath) : [],
                summable: false,
            },
            {
                target: { kind: "event", eventKind: kind, part: "endsAt" },
                group: "Events",
                label: `${TRACKER_EVENT_KIND_LABELS[kind]}: ends at`,
                paths: on ? splitPaths(item.endsAtPath) : [],
                summable: false,
            },
        );
    }

    for (const exp of step.exports) {
        const name = exp.key.trim();
        if (!name) continue;
        options.push({ target: { kind: "export", name }, group: "Exports", label: `Export ${name}`, paths: splitPaths(exp.value), summable: false });
    }
    options.push({ target: { kind: "newExport" }, group: "Exports", label: "New export", paths: [], summable: false });
    return options;
}

// A name for a new export from the key it reads, e.g. "id" from "response.id",
// kept clear of the step's other exports.
function exportName(path: string, step: StepFormState): string {
    const last = path.split(/(?<!\\)\./).pop()?.replace(/\\/g, "") ?? "";
    const base = /^[A-Za-z_][A-Za-z0-9_]*$/.test(last) ? last : "value";
    const taken = new Set(step.exports.map((e) => e.key.trim()));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}${n}`)) n++;
    return `${base}${n}`;
}

// The change to the step that makes target read path. With "add" the path joins
// the ones it already reads (for fields the server sums); otherwise it replaces them.
export function applyMapping(step: StepFormState, target: MapTarget, path: string, mode: "replace" | "add" = "replace"): Partial<StepFormState> {
    const joined = (current: string) => (mode === "add" && splitPaths(current).length > 0 ? [...splitPaths(current), path].join(", ") : path);

    switch (target.kind) {
        case "field":
            return {
                response: { ...step.response, [target.key]: { path: joined(String(step.response[target.key]?.path ?? "")) } },
            };
        case "custom": {
            const row = step.response.custom.find((c) => c.key === target.metricKey);
            const custom = row
                ? step.response.custom.map((c) => (c === row ? { ...c, path: joined(c.path) } : c))
                : [...step.response.custom, { id: newCustomMetricRowId(), key: target.metricKey, path }];
            return { response: { ...step.response, custom } };
        }
        case "event": {
            const item = step.response.tracker_events[target.eventKind];
            const patch = target.part === "active" ? { activePath: path } : { endsAtPath: path };
            return {
                response: {
                    ...step.response,
                    tracker_events: { ...step.response.tracker_events, [target.eventKind]: { ...item, enabled: true, ...patch } },
                },
            };
        }
        case "export":
            return { exports: step.exports.map((e) => (e.key.trim() === target.name ? { ...e, value: path } : e)) };
        case "newExport":
            return { exports: [...step.exports, { key: exportName(path, step), value: path }] };
    }
}

// What reads each path in the step, for marking values in the response.
export function optionsByPath(step: StepFormState, customMetrics: CustomMetricDefFormItem[]): Map<string, TargetOption[]> {
    const byPath = new Map<string, TargetOption[]>();
    for (const option of targetOptions(step, customMetrics)) {
        for (const path of option.paths) {
            byPath.set(path, [...(byPath.get(path) ?? []), option]);
        }
    }
    return byPath;
}

// The change to the step that stops target reading path. Other paths it reads
// stay. A custom metric row or an export left with no path is removed, since
// it can't be saved empty; an event with neither path is switched off.
export function removeMapping(step: StepFormState, target: MapTarget, path: string): Partial<StepFormState> {
    const without = (current: string) => splitPaths(current).filter((p) => p !== path).join(", ");

    switch (target.kind) {
        case "field":
            return {
                response: { ...step.response, [target.key]: { path: without(String(step.response[target.key]?.path ?? "")) } },
            };
        case "custom": {
            const custom = step.response.custom
                .map((c) => (c.key === target.metricKey ? { ...c, path: without(c.path) } : c))
                .filter((c) => c.key !== target.metricKey || c.path !== "");
            return { response: { ...step.response, custom } };
        }
        case "event": {
            const item = step.response.tracker_events[target.eventKind];
            const next = target.part === "active" ? { ...item, activePath: without(item.activePath) } : { ...item, endsAtPath: without(item.endsAtPath) };
            if (!next.activePath && !next.endsAtPath) next.enabled = false;
            return { response: { ...step.response, tracker_events: { ...step.response.tracker_events, [target.eventKind]: next } } };
        }
        case "export":
            return { exports: step.exports.filter((e) => e.key.trim() !== target.name || splitPaths(e.value).some((p) => p !== path)) };
        case "newExport":
            return {};
    }
}

// The warning field names the server uses (the extractors' YAML names) for
// each response field the form shows.
export const WARNING_FIELD: Record<ResponseFieldKey, string> = {
    uploaded: "uploaded",
    downloaded: "downloaded",
    bonus_points: "bonusPoints",
    user_group: "userGroup",
    seeding: "seeding",
    seedsize: "seedsize",
    uploads: "uploads",
    snatched: "snatched",
    tokens: "tokens",
    connectable: "connectable",
    required_ratio: "requiredRatio",
    average_seedtime: "averageSeedtime",
    join_date: "joinDate",
};

const BYTE_FIELDS = new Set<ResponseFieldKey>(["uploaded", "downloaded", "seedsize"]);

// A value the server read, as the rest of the app shows it: sizes in bytes as
// GiB and so on, seed time as a length, the join date in the local time.
export function formatExtracted(key: ResponseFieldKey, value: unknown): string {
    if (BYTE_FIELDS.has(key)) return formatByteSize(Number(value));
    if (key === "average_seedtime") return formatLength(Number(value));
    if (key === "join_date") return new Date(String(value)).toLocaleString();
    return String(value);
}

export function formatCustomValue(value: unknown, type: string | undefined): string {
    return type === "bytes" ? formatByteSize(Number(value)) : String(value);
}

export interface ReadResult {
    ok: boolean;
    text: string;
}

const WARNING_TEXT = {
    missing: "Not in the response",
    null: "The response has null here",
} as const;

// What the server read for one option from the processed response, or null
// when the option reads nothing.
export function readResult(option: TargetOption, processed: PreviewProcessStep, customMetrics: CustomMetricDefFormItem[]): ReadResult | null {
    if (option.paths.length === 0) return null;
    const warning = (field: string): ReadResult | null => {
        const w = processed.warnings.find((x) => x.field === field);
        if (!w) return null;
        return { ok: false, text: w.kind === "invalid" ? w.message : WARNING_TEXT[w.kind] };
    };
    const extracted = processed.extracted ?? {};
    const t = option.target;
    switch (t.kind) {
        case "field": {
            if (t.key === "connectable") return { ok: false, text: "The server doesn't read this field yet" };
            const value = extracted[t.key];
            if (value !== undefined) return { ok: true, text: formatExtracted(t.key, value) };
            return warning(WARNING_FIELD[t.key]) ?? { ok: false, text: "Not read" };
        }
        case "custom": {
            const value = extracted.custom?.[t.metricKey];
            const type = customMetrics.find((m) => m.key.trim() === t.metricKey)?.type;
            if (value !== undefined) return { ok: true, text: formatCustomValue(value, type) };
            return warning(`custom.${t.metricKey}`) ?? { ok: false, text: "Not read" };
        }
        case "event": {
            const observed = extracted.tracker_events?.[t.eventKind];
            if (observed) {
                if (observed.state === "none") return { ok: true, text: "Not running" };
                return { ok: true, text: observed.ends_at ? `Running until ${new Date(observed.ends_at).toLocaleString()}` : "Running" };
            }
            return warning(`trackerEvents.${t.eventKind}`) ?? { ok: false, text: "Not read" };
        }
        case "export": {
            const value = processed.exports?.[t.name];
            return value !== undefined ? { ok: true, text: value } : { ok: false, text: "Not in the response" };
        }
        case "newExport":
            return null;
    }
}
