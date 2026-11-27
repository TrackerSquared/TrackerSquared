import { useMemo } from "react";
import { METRIC_COLOR_KEYS, metricColorVar, type MetricColorKey, type MetricColorOverrides } from "../../utils/metricColors";
import type { ThemeId } from "../../themes/themes";

const LABELS: Record<MetricColorKey, string> = {
    upload: "Upload",
    download: "Download",
    buffer: "Buffer",
    raw_buffer: "Raw buffer",
    ratio: "Ratio",
    required_ratio: "Required ratio",
    bonus_points: "Bonus points",
    redeemable: "Redeemable upload",
    potential_upload: "Potential upload",
    redeemable_tokens: "Redeemable tokens",
    potential_tokens: "Potential tokens",
    seeding: "Seeding",
    seedsize: "Seed size",
    uploads: "Uploads",
    snatched: "Snatched",
    tokens: "Tokens",
    average_seedtime: "Avg seedtime",
    custom: "Custom metrics",
};

// Each metric's default colour, read from the theme CSS: a throwaway element
// with data-theme gets the defaults from tokens.css, without the user's
// colours set on <html>.
function readDefaults(theme: ThemeId): Record<MetricColorKey, string> {
    const probe = document.createElement("div");
    probe.dataset.theme = theme;
    probe.hidden = true;
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const defaults = Object.fromEntries(
        METRIC_COLOR_KEYS.map((key) => [key, style.getPropertyValue(metricColorVar(key)).trim()])
    ) as Record<MetricColorKey, string>;
    probe.remove();
    return defaults;
}

interface MetricColorPickerProps {
    value: MetricColorOverrides;
    theme: ThemeId;
    onChange: (colors: MetricColorOverrides) => void;
}

// A colour swatch per metric: its chart line, cards and chips everywhere.
// Changed ones get a reset back to the default.
export function MetricColorPicker({ value, theme, onChange }: MetricColorPickerProps) {
    const defaults = useMemo(() => readDefaults(theme), [theme]);

    const set = (key: MetricColorKey, color: string) => onChange({ ...value, [key]: color });
    const reset = (key: MetricColorKey) => {
        const next = { ...value };
        delete next[key];
        onChange(next);
    };
    const changed = METRIC_COLOR_KEYS.filter((key) => value[key]);

    return (
        <div className="space-y-3">
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
                {METRIC_COLOR_KEYS.map((key) => {
                    const color = value[key] ?? defaults[key];
                    const id = `metric-color-${key}`;
                    return (
                        <li key={key} className="flex items-center gap-2.5 min-w-0">
                            <input
                                id={id}
                                type="color"
                                value={color}
                                onChange={(e) => set(key, e.target.value)}
                                className="w-7 h-7 shrink-0 rounded-md border border-line-strong bg-raised p-0.5 cursor-pointer"
                            />
                            <label htmlFor={id} className="flex-1 min-w-0 text-xs font-semibold text-fg-secondary truncate cursor-pointer">
                                {LABELS[key]}
                            </label>
                            {value[key] && (
                                <button
                                    type="button"
                                    onClick={() => reset(key)}
                                    title={`Back to the default (${defaults[key]})`}
                                    className="text-2xs font-semibold text-fg-muted hover:text-fg cursor-pointer"
                                >
                                    Reset
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
            {changed.length > 0 && (
                <button
                    type="button"
                    onClick={() => onChange({})}
                    className="text-xs font-semibold text-accent-fg hover:text-accent-strong cursor-pointer"
                >
                    Reset all {changed.length} to the defaults
                </button>
            )}
        </div>
    );
}
