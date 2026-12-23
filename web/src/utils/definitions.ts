import type { CustomField, CustomMetricDef, Definition, FieldExtractor, ResponseDef, TrackerEventExtractor } from "../types/tracker";
import { TRACKER_EVENT_KIND_LABELS, type TrackerEventKind } from "../types/trackerEvents.ts";

// Whether the server can sync this tracker through its API, which it does when
// the definition lists at least one step.
export function supportsApiSync(def: Pick<Definition, "steps"> | undefined): boolean {
    return (def?.steps?.length ?? 0) > 0;
}

// Whether an API sync reads the join date, so the server can fill it in after
// the first sync. Userscripts may send one too, but they can't be relied on.
export function apiReadsJoinDate(def: Pick<Definition, "steps"> | undefined): boolean {
    return def?.steps?.some((step) => step.response?.join_date) ?? false;
}

// One kind of tracker event in the definition editor. A kind that isn't
// enabled isn't read by the step; its fields are kept so turning it back on
// restores them. Empty text fields mean not set.
export interface TrackerEventFormItem {
    enabled: boolean;
    activePath: string;
    endsAtPath: string;
    format: string;
    location: string;
}

export type TrackerEventsForm = Record<TrackerEventKind, TrackerEventFormItem>;

export const TRACKER_EVENT_KINDS = Object.keys(TRACKER_EVENT_KIND_LABELS) as TrackerEventKind[];

const pathText = (extractor: FieldExtractor | undefined) =>
    Array.isArray(extractor?.path) ? extractor.path.join(", ") : (extractor?.path ?? "");

export function trackerEventsToForm(events: ResponseDef["tracker_events"]): TrackerEventsForm {
    const form = {} as TrackerEventsForm;
    for (const kind of TRACKER_EVENT_KINDS) {
        const extractor = events?.[kind];
        form[kind] = {
            enabled: Boolean(extractor),
            activePath: pathText(extractor?.active),
            endsAtPath: pathText(extractor?.ends_at),
            format: extractor?.ends_at?.format ?? "",
            location: extractor?.ends_at?.location ?? "",
        };
    }
    return form;
}

// Throws when an enabled kind has nothing to read, or says how to read an end
// time but not where it is, rather than dropping what was entered.
// Everything else is left to the server to check.
export function formToTrackerEvents(form: TrackerEventsForm, stepName: string): ResponseDef["tracker_events"] {
    const events: NonNullable<ResponseDef["tracker_events"]> = {};
    for (const kind of TRACKER_EVENT_KINDS) {
        const item = form[kind];
        if (!item.enabled) continue;
        const activePath = item.activePath.trim();
        const endsAtPath = item.endsAtPath.trim();
        const format = item.format.trim();
        const location = item.location.trim();
        const label = TRACKER_EVENT_KIND_LABELS[kind].toLowerCase();
        if (!endsAtPath && !activePath) {
            throw new Error(`Step '${stepName}': ${label} needs an end time path or an active flag path`);
        }
        if (!endsAtPath && (format || location)) {
            throw new Error(`Step '${stepName}': ${label} has a time format or time zone, so it needs an end time path`);
        }
        const extractor: TrackerEventExtractor = {};
        if (activePath) extractor.active = { path: activePath };
        if (endsAtPath) {
            extractor.ends_at = { path: endsAtPath };
            if (format) extractor.ends_at.format = format;
            if (location) extractor.ends_at.location = location;
        }
        events[kind] = extractor;
    }
    return Object.keys(events).length > 0 ? events : undefined;
}

export const CUSTOM_METRIC_TYPES = ["int", "float", "bytes"] as const;
export type CustomMetricType = (typeof CUSTOM_METRIC_TYPES)[number];

// A custom metric the definition declares, as the editor holds it. An empty
// name or icon means not set.
export interface CustomMetricDefFormItem {
    id: string;
    key: string;
    name: string;
    type: CustomMetricType;
    icon: string;
}

// A step reading one of the declared custom metrics from its response. The
// type comes from the declaration.
export interface CustomMetricFormItem {
    id: string;
    key: string;
    path: string;
}

// An id for a new row reading a custom metric in a step.
export function newCustomMetricRowId(): string {
    return `cm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function newCustomMetricDef(): CustomMetricDefFormItem {
    return { id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, key: "", name: "", type: "int", icon: "" };
}

export function customMetricsToForm(defs: Definition["custom_metrics"]): CustomMetricDefFormItem[] {
    return Object.entries(defs ?? {}).map(([key, def], i) => ({
        id: `cmd-${i}-${key}`,
        key,
        name: def.name ?? "",
        type: def.type as CustomMetricType,
        icon: def.icon ?? "",
    }));
}

// The declarations to save. Every metric needs a key, used once.
export function formToCustomMetrics(items: CustomMetricDefFormItem[]): Definition["custom_metrics"] {
    const defs: Record<string, CustomMetricDef> = {};
    for (const item of items) {
        const key = item.key.trim();
        if (!key) throw new Error("Every custom metric needs a key");
        if (defs[key]) throw new Error(`Custom metric '${key}' is declared more than once`);
        const def: CustomMetricDef = { type: item.type };
        const name = item.name.trim();
        if (name) def.name = name;
        if (item.icon) def.icon = item.icon;
        defs[key] = def;
    }
    return Object.keys(defs).length > 0 ? defs : undefined;
}

export function stepCustomFieldsToForm(fields: CustomField[] | undefined): CustomMetricFormItem[] {
    return (fields ?? []).map((field, i) => ({
        id: `cf-${i}-${field.key}`,
        key: field.key,
        path: Array.isArray(field.path) ? field.path.join(", ") : field.path,
    }));
}

// What a step reads, each with its declared type (the server still wants it on
// the step). Each row has to name a declared metric and a path.
export function formToStepCustomFields(
    items: CustomMetricFormItem[],
    defs: Definition["custom_metrics"],
    stepName: string,
): CustomField[] | undefined {
    const fields = items.map((item): CustomField => {
        if (!item.key) throw new Error(`Step '${stepName}': choose a custom metric for each custom metric row`);
        const def = defs?.[item.key];
        if (!def) throw new Error(`Step '${stepName}': custom metric '${item.key}' isn't declared on the Metrics tab`);
        const path = item.path.trim();
        if (!path) throw new Error(`Step '${stepName}': custom metric '${item.key}' needs a JSON path`);
        return {
            key: item.key,
            type: def.type,
            path: path.includes(",") ? path.split(",").map((p) => p.trim()).filter(Boolean) : path,
        };
    });
    return fields.length > 0 ? fields : undefined;
}
