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
    help: string;
}

export const USERSCRIPT_FIELDS: UserscriptField[] = [
    {
        defaultKey: "defaultUserscriptCooldownMinutes",
        overrideKey: "cooldownMinutes",
        param: "cooldown",
        label: "Execution Cooldown",
        unit: "minutes",
        suffix: "m",
        help: "Minimum time between automated stat scrapes.",
    },
    {
        defaultKey: "defaultUserscriptNotificationCooldownMinutes",
        overrideKey: "cooldownNotifs",
        param: "notifs",
        label: "Notification Cooldown",
        unit: "minutes",
        suffix: "m",
        help: "Minimum time between on-page skip / rate-limit notices.",
    },
    {
        defaultKey: "defaultUserscriptRetryCount",
        overrideKey: "retryCount",
        param: "retries",
        label: "Retries",
        unit: "attempts",
        suffix: "",
        help: "Failed scrapes in a row before the script backs off.",
    },
    {
        defaultKey: "defaultUserscriptBackoffMinutes",
        overrideKey: "backoffMinutes",
        param: "backoff",
        label: "Backoff",
        unit: "minutes",
        suffix: "m",
        help: "How long to wait after too many failures before trying again.",
    },
];
