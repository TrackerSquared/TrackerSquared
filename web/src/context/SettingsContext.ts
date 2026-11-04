import { createContext, useContext } from "react";
import {
    type UserSettings,
    DEFAULT_USER_SETTINGS,
} from "../types/settings";

export interface SettingsContextType {
    settings: UserSettings;
    updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => void;
    resetSettings: () => void;
}

export const SettingsContext = createContext<SettingsContextType>({
    settings: DEFAULT_USER_SETTINGS,
    updateSetting: () => {},
    resetSettings: () => {},
});

export function useSettings() {
    return useContext(SettingsContext);
}
