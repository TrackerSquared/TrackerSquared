import React, { useState, useEffect, useCallback } from "react";
import {
    loadUserSettings,
    saveUserSettings,
    type UserSettings,
    DEFAULT_USER_SETTINGS,
} from "../types/settings";
import { SettingsContext } from "./SettingsContext";

export function SettingsProvider({ children }: { children: React.ReactNode }) {
    const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());

    const updateSetting = useCallback(<K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
        setSettings((prev) => {
            const next = { ...prev, [key]: value };
            saveUserSettings(next);
            return next;
        });
    }, []);

    const resetSettings = useCallback(() => {
        setSettings(DEFAULT_USER_SETTINGS);
        saveUserSettings(DEFAULT_USER_SETTINGS);
    }, []);

    // Theme management: synchronizes .dark class on <html> with user setting and system preference
    useEffect(() => {
        const root = document.documentElement;
        const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

        const applyTheme = () => {
            const theme = settings.theme || "system";
            const isDark =
                theme === "dark" ||
                (theme === "system" && mediaQuery.matches);

            if (isDark) {
                root.classList.add("dark");
            } else {
                root.classList.remove("dark");
            }
        };

        applyTheme();

        const listener = () => {
            if (settings.theme === "system") {
                applyTheme();
            }
        };

        mediaQuery.addEventListener("change", listener);
        return () => mediaQuery.removeEventListener("change", listener);
    }, [settings.theme]);

    useEffect(() => {
        const handleStorage = (e: StorageEvent) => {
            if (e.key === "tracker_squared_user_settings" && e.newValue) {
                try {
                    const parsed = JSON.parse(e.newValue);
                    setSettings((prev) => ({ ...prev, ...parsed }));
                } catch {
                    // Ignore parse error
                }
            }
        };

        window.addEventListener("storage", handleStorage);
        return () => {
            window.removeEventListener("storage", handleStorage);
        };
    }, []);

    return (
        <SettingsContext.Provider value={{ settings, updateSetting, resetSettings }}>
            {children}
        </SettingsContext.Provider>
    );
}
