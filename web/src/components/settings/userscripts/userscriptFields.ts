import type { UserSettings } from "../../../types/settings";
import type { UserscriptParams, UserscriptValues } from "../../../utils/userscriptParams";

// The settings baked into each userscript, as shown on the Userscripts page:
// the default (stored in UserSettings), the per-tracker override key, and the
// matching effective parameter.
export interface UserscriptField {
    defaultKey: keyof Pick<
        UserSettings,
        | "defaultUserscriptCooldownMinutes"
        | "defaultUserscriptNotificationCooldownMinutes"
        | "defaultUserscriptRetryCount"
        | "defaultUserscriptBackoffMinutes"
    >;
    overrideKey: keyof UserscriptValues;
    param: keyof UserscriptParams;
    label: string;
    unit: string;
    // Appended to values in "Browser: 30m"-style badges.
    suffix: string;
    // Follows the value in the one-line summary, e.g. "30m between syncs".
    summary: string;
    help: string;
}

export const USERSCRIPT_FIELDS: UserscriptField[] = [
    {
        defaultKey: "defaultUserscriptCooldownMinutes",
        overrideKey: "cooldownMinutes",
        param: "cooldown",
        label: "Time between syncs",
        unit: "minutes",
        suffix: "m",
        summary: "between syncs",
        help: "The shortest gap between two syncs from the same browser.",
    },
    {
        defaultKey: "defaultUserscriptNotificationCooldownMinutes",
        overrideKey: "cooldownNotifs",
        param: "notifs",
        label: "Time between notices",
        unit: "minutes",
        suffix: "m",
        summary: "between notices",
        help: "The shortest gap between the small notices the script shows on the tracker's page.",
    },
    {
        defaultKey: "defaultUserscriptRetryCount",
        overrideKey: "retryCount",
        param: "retries",
        label: "Retries",
        unit: "attempts",
        suffix: "",
        summary: "retries",
        help: "Failed syncs in a row before the script waits longer.",
    },
    {
        defaultKey: "defaultUserscriptBackoffMinutes",
        overrideKey: "backoffMinutes",
        param: "backoff",
        label: "Backoff",
        unit: "minutes",
        suffix: "m",
        summary: "backoff",
        help: "How long to wait after too many failures before trying again.",
    },
];
