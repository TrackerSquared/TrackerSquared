import type { UserSettings } from "../types/settings";
import { storageKey } from "./viewState.ts";

// The settings baked into a userscript when it's downloaded.
export interface UserscriptParams {
    cooldown: number; // minutes between scrapes
    notifs: number; // minutes between on-site notifications
    retries: number; // consecutive failed scrapes before backing off
    backoff: number; // minutes to wait after too many failures
}

// Values that can be set per tracker, or that an installed script reports in
// its ts:userscript-pong. Missing values fall through to the next source.
export interface UserscriptValues {
    cooldownMinutes?: number;
    cooldownNotifs?: number;
    retryCount?: number;
    backoffMinutes?: number;
}

export type UserscriptDefaults = Pick<
    UserSettings,
    | "defaultUserscriptCooldownMinutes"
    | "defaultUserscriptNotificationCooldownMinutes"
    | "defaultUserscriptRetryCount"
    | "defaultUserscriptBackoffMinutes"
>;

// The effective settings for one tracker's script: its override wins, then
// what the installed script reports, then the user's defaults. `isCustom` is
// true when anything differs from the defaults.
export function effectiveUserscriptParams(
    defaults: UserscriptDefaults,
    override?: UserscriptValues,
    installed?: UserscriptValues
): UserscriptParams & { isCustom: boolean } {
    const fallback: UserscriptParams = {
        cooldown: defaults.defaultUserscriptCooldownMinutes,
        notifs: defaults.defaultUserscriptNotificationCooldownMinutes,
        retries: defaults.defaultUserscriptRetryCount,
        backoff: defaults.defaultUserscriptBackoffMinutes,
    };
    const params: UserscriptParams = {
        cooldown: override?.cooldownMinutes ?? installed?.cooldownMinutes ?? fallback.cooldown,
        notifs: override?.cooldownNotifs ?? installed?.cooldownNotifs ?? fallback.notifs,
        retries: override?.retryCount ?? installed?.retryCount ?? fallback.retries,
        backoff: override?.backoffMinutes ?? installed?.backoffMinutes ?? fallback.backoff,
    };
    const isCustom = (Object.keys(params) as (keyof UserscriptParams)[]).some((k) => params[k] !== fallback[k]);
    return { ...params, isCustom };
}

// Per-tracker overrides live in this browser, keyed by the tracker's slug.
export const USERSCRIPT_OVERRIDES_KEY = storageKey("userscripts", "overrides");

// Set once the user ticks "don't show again" on the install drawer.
export const USERSCRIPT_SKIP_MODAL_KEY = storageKey("userscripts", "skip_install_modal");

export function userscriptKey(slug: string): string {
    return slug.toLowerCase().trim();
}

// The scripts in this browser the server no longer has, by tracker slug, so
// they can be uninstalled. `available` must be the full, loaded list: an empty
// one flags every script.
export function retiredInstalls(available: { slug: string }[], installedSlugs: string[]): string[] {
    const served = new Set(available.map((s) => userscriptKey(s.slug)));
    return installedSlugs.filter((slug) => !served.has(userscriptKey(slug))).sort();
}

export function loadUserscriptOverrides(): Record<string, UserscriptValues> {
    try {
        const raw = localStorage.getItem(USERSCRIPT_OVERRIDES_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

export function saveUserscriptOverrides(overrides: Record<string, UserscriptValues>): void {
    try {
        localStorage.setItem(USERSCRIPT_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch {
        // Storage can be unavailable (private mode); overrides just won't persist.
    }
}
