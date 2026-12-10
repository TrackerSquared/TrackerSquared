// URL params the Analytics tabs keep their own state in. Switching tab
// clears them all, so one tab's filters don't linger in the next tab's URL.
export const ANALYTICS_TAB_PARAMS = [
    "q",
    "metric",
    "sort",
    "dir",
    "preset",
    "a",
    "b",
    "category",
    "tier",
    "view",
    "data",
    "tracker",
    "prev",
    "unit",
    "per",
    "period",
    "year",
    "month",
] as const;
