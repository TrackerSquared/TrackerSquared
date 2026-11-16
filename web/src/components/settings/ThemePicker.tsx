import { isDarkScheme, THEMES, type ModeOption, type ThemeId } from "../../themes/themes";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { CheckIcon } from "../ui/icons";

interface ThemePickerProps {
    value: ThemeId;
    mode: ModeOption;
    onChange: (theme: ThemeId) => void;
}

// One card per theme. Each preview is drawn in its own theme (data-theme on
// the preview), light or dark as the current mode would show it, so it needs
// no swatch data of its own.
export function ThemePicker({ value, mode, onChange }: ThemePickerProps) {
    const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {THEMES.map((theme) => {
                const selected = theme.id === value;
                const dark = isDarkScheme(mode, theme, systemDark);
                return (
                    <button
                        key={theme.id}
                        type="button"
                        aria-pressed={selected}
                        title={theme.credit}
                        onClick={() => onChange(theme.id)}
                        className={`group text-left rounded-xl p-1.5 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                            selected ? "border-focus bg-accent-soft" : "border-line-strong hover:border-line-emphasis"
                        }`}
                    >
                        <div
                            data-theme={theme.id}
                            className={`${dark ? "dark" : ""} rounded-lg border border-line bg-canvas p-2`}
                            aria-hidden
                        >
                            <div className="rounded-md border border-line bg-surface p-2 space-y-1.5 shadow-2xs">
                                <div className="h-1.5 w-3/5 rounded-full bg-fg" />
                                <div className="h-1.5 w-4/5 rounded-full bg-fg-subtle" />
                                <div className="flex items-center gap-1 pt-1">
                                    <span className="h-3 w-7 rounded bg-accent" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-success" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-warning" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-danger" />
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-1 pt-1.5">
                            <span className="min-w-0">
                                <span className="block text-xs font-semibold text-fg truncate">{theme.label}</span>
                                {theme.darkOnly && <span className="block text-3xs text-fg-muted">Dark only</span>}
                            </span>
                            {selected && <CheckIcon className="w-3.5 h-3.5 shrink-0 text-accent-fg" strokeWidth={3} />}
                        </div>
                    </button>
                );
            })}
        </div>
    );
}
