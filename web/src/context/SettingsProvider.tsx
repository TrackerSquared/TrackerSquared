import React, { useState, useEffect, useCallback } from "react";
import {
    loadUserSettings,
    saveUserSettings,
    settingsFromStored,
    type UserSettings,
    DEFAULT_USER_SETTINGS,
} from "../types/settings";
import { isDarkScheme, themeInfo } from "../themes/themes";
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

    // Puts the theme on <html> (data-theme) and draws it light or dark (the
    // .dark class), following the device when the mode is "system". The
    // pre-paint script in index.html does the same before the app loads.
    useEffect(() => {
        const root = document.documentElement;
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        const theme = themeInfo(settings.theme);
        const apply = () => {
            root.dataset.theme = theme.id;
            root.classList.toggle("dark", isDarkScheme(settings.mode, theme, media.matches));
        };
        apply();
        media.addEventListener("change", apply);
        return () => media.removeEventListener("change", apply);
    }, [settings.mode, settings.theme]);

    useEffect(() => {
        const handleStorage = (e: StorageEvent) => {
            if (e.key === "tracker_squared_user_settings" && e.newValue) {
                try {
                    setSettings(settingsFromStored(JSON.parse(e.newValue)));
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
