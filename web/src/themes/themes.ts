// The colour themes a user can pick. Each has a CSS file in this folder,
// imported from index.css, that sets the values in tokens.css for its light
// and dark variants (see the top of tokens.css).
//
// Adding a theme: write its CSS file, import it in index.css, add it here,
// credit its palette in LICENSES.md and run `npm run contrast`.
// This file is also read by vite.config.ts (for the pre-paint script in
// index.html) and scripts/contrast.ts, so it mustn't import anything.

export interface ThemeInfo {
    id: string;
    label: string;
    // Where the palette comes from, shown on hover in the picker.
    credit?: string;
    // The palette only has a dark variant, so the light/dark/system mode
    // doesn't apply to it.
    darkOnly?: boolean;
}

const THEME_LIST = [
    { id: "tracker2", label: "Tracker²" },
    { id: "catppuccin", label: "Catppuccin", credit: "Latte and Mocha palettes by Catppuccin, MIT licence" },
    { id: "nord", label: "Nord", credit: "Nord palette by Sven Greb, MIT licence" },
    { id: "gruvbox", label: "Gruvbox", credit: "Gruvbox palette by morhetz, MIT/X11 licence" },
    { id: "dracula", label: "Dracula", credit: "Dracula and Alucard palettes by Dracula Theme, MIT licence" },
    { id: "tokyo-night", label: "Tokyo Night", credit: "Tokyo Night palettes by Enkia, MIT licence" },
] as const satisfies readonly ThemeInfo[];

export type ThemeId = (typeof THEME_LIST)[number]["id"];

export const THEMES: readonly (ThemeInfo & { id: ThemeId })[] = THEME_LIST;

export const DEFAULT_THEME: ThemeId = "tracker2";

export type ModeOption = "system" | "light" | "dark";

export const MODES: readonly ModeOption[] = ["system", "light", "dark"];

export function isThemeId(value: unknown): value is ThemeId {
    return THEMES.some((t) => t.id === value);
}

export function isModeOption(value: unknown): value is ModeOption {
    return MODES.includes(value as ModeOption);
}

export function themeInfo(id: ThemeId): ThemeInfo {
    return THEMES.find((t) => t.id === id)!;
}

// Whether a theme is drawn dark: always for a dark-only theme, otherwise as
// the mode says, with "system" following the device.
export function isDarkScheme(mode: ModeOption, theme: ThemeInfo, systemDark: boolean): boolean {
    if (theme.darkOnly) return true;
    if (mode === "system") return systemDark;
    return mode === "dark";
}
