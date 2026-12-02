import { DEFAULT_LAYOUT, reconcileLayout, type DashboardLayout } from "../components/dashboard/layout.ts";
import { DEFAULT_THEME, isModeOption, isThemeId, type ModeOption, type ThemeId } from "../themes/themes.ts";
import { metricColorsFromStored, type MetricColorOverrides } from "../utils/metricColors.ts";

export type { ModeOption, ThemeId };

export type DashboardRangeOption = "1d" | "1w" | "1m";
export type UnitSystemOption = "binary" | "decimal"; // binary = KiB/MiB/GiB, decimal = KB/MB/GB
export type TimeFormatOption = "relative" | "absolute";

export interface UserSettings {
    defaultDashboardRange: DashboardRangeOption;
    unitSystem: UnitSystemOption;
    timeFormat: TimeFormatOption;
    // Light, dark or follow the device.
    mode: ModeOption;
    // The colour theme (see themes/themes.ts).
    theme: ThemeId;
    // Metric colours picked in place of the defaults in themes/tokens.css.
    metricColors: MetricColorOverrides;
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
    mode: "system",
    theme: DEFAULT_THEME,
    metricColors: {},
    dashboardLayout: DEFAULT_LAYOUT,
    combineBonusAndBuffer: true,
    defaultUserscriptCooldownMinutes: 30,
    defaultUserscriptNotificationCooldownMinutes: 5,
    defaultUserscriptRetryCount: 3,
    defaultUserscriptBackoffMinutes: 60,
};

const STORAGE_KEY = "tracker_squared_user_settings";

let memorySettingsCache: UserSettings | null = null;

// Settings as saved by this or an older version of the app, with anything
// missing filled from the defaults. Before themes, "theme" held the mode
// (light, dark or system), so a stored theme that's a mode moves there. A
// theme that no longer exists falls back to the default.
export function settingsFromStored(parsed: unknown): UserSettings {
    const stored = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
    const legacyMode = isModeOption(stored.theme) ? stored.theme : undefined;
    return {
        ...DEFAULT_USER_SETTINGS,
        ...stored,
        mode: isModeOption(stored.mode) ? stored.mode : (legacyMode ?? DEFAULT_USER_SETTINGS.mode),
        theme: isThemeId(stored.theme) ? stored.theme : DEFAULT_USER_SETTINGS.theme,
        metricColors: metricColorsFromStored(stored.metricColors),
        dashboardLayout: reconcileLayout(stored.dashboardLayout),
    };
}

export function loadUserSettings(): UserSettings {
    if (memorySettingsCache) return memorySettingsCache;
    try {
        const item = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
        if (!item) {
            memorySettingsCache = DEFAULT_USER_SETTINGS;
            return DEFAULT_USER_SETTINGS;
        }
        const loaded = settingsFromStored(JSON.parse(item));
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
    check_for_updates: boolean; // check GitHub daily for a new release
}

export type GeneralSettingKey = keyof GeneralSettings;
