import { DEFAULT_LAYOUT, reconcileLayout, type DashboardLayout } from "../components/dashboard/layout.ts";

export type DashboardRangeOption = "1d" | "1w" | "1m";
export type UnitSystemOption = "binary" | "decimal"; // binary = KiB/MiB/GiB, decimal = KB/MB/GB
export type TimeFormatOption = "relative" | "absolute";
export type ThemeOption = "system" | "light" | "dark";

export interface UserSettings {
    defaultDashboardRange: DashboardRangeOption;
    unitSystem: UnitSystemOption;
    timeFormat: TimeFormatOption;
    theme: ThemeOption;
    dashboardLayout: DashboardLayout;
    combineBonusAndBuffer: boolean;
    defaultUserscriptCooldownMinutes: number;
    defaultUserscriptNotificationCooldownMinutes: number;
    defaultUserscriptRetryCount: number;
    defaultUserscriptBackoffMinutes: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
    defaultDashboardRange: "1w",
    unitSystem: "binary",
    timeFormat: "relative",
    theme: "system",
    dashboardLayout: DEFAULT_LAYOUT,
    combineBonusAndBuffer: true,
    defaultUserscriptCooldownMinutes: 30,
    defaultUserscriptNotificationCooldownMinutes: 5,
    defaultUserscriptRetryCount: 3,
    defaultUserscriptBackoffMinutes: 60,
};

const STORAGE_KEY = "tracker_squared_user_settings";

let memorySettingsCache: UserSettings | null = null;

export function loadUserSettings(): UserSettings {
    if (memorySettingsCache) return memorySettingsCache;
    try {
        const item = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
        if (!item) {
            memorySettingsCache = DEFAULT_USER_SETTINGS;
            return DEFAULT_USER_SETTINGS;
        }
        const parsed = JSON.parse(item);
        const loaded: UserSettings = {
            ...DEFAULT_USER_SETTINGS,
            ...parsed,
            dashboardLayout: reconcileLayout(parsed?.dashboardLayout),
        };
        memorySettingsCache = loaded;
        return loaded;
    } catch {
        memorySettingsCache = DEFAULT_USER_SETTINGS;
        return DEFAULT_USER_SETTINGS;
    }
}

export function saveUserSettings(settings: UserSettings): void {
    memorySettingsCache = settings;
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        }
    } catch (err) {
        console.error("Failed to save user settings to localStorage", err);
    }
}

// Server-side settings (GET/PATCH /api/settings), unlike UserSettings which
// live in this browser. Defaults are filled in by the server.
export interface GeneralSettings {
    userscript_warning_time: number; // seconds without userscript data before it's stale
    failure_count_before_warning: number; // missed api/qui syncs before a source is stale
}

export type GeneralSettingKey = keyof GeneralSettings;
