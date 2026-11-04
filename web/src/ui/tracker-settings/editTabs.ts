// The tabs of the tracker edit drawer, also used in ?edit=<tab> links.
export type TrackerEditTab = "details" | "credentials" | "sources";

export function isTrackerEditTab(value: string | null): value is TrackerEditTab {
    return value === "details" || value === "credentials" || value === "sources";
}
