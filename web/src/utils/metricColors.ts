// The colour each metric is drawn in: its chart line, its cards and its
// chips. The colours themselves are the --metric-* variables in
// themes/tokens.css, so a theme or the user can change them.

export const METRIC_COLOR_KEYS = [
    "upload",
    "download",
    "buffer",
    "raw_buffer",
    "ratio",
    "required_ratio",
    "bonus_points",
    "redeemable",
    "potential_upload",
    "redeemable_tokens",
    "potential_tokens",
    "seeding",
    "seedsize",
    "uploads",
    "snatched",
    "tokens",
    "average_seedtime",
    // Custom metrics, which have no colour of their own.
    "custom",
] as const;

export type MetricColorKey = (typeof METRIC_COLOR_KEYS)[number];

// The CSS variable behind a metric's colour, e.g. --metric-raw-buffer.
export function metricColorVar(key: MetricColorKey): string {
    return `--metric-${key.replace(/_/g, "-")}`;
}

// The colours the user has picked in place of the defaults, by metric. Hex
// (#rrggbb), which is what a colour input gives and takes.
export type MetricColorOverrides = Partial<Record<MetricColorKey, string>>;

const HEX = /^#[0-9a-f]{6}$/i;

export function isMetricColorKey(value: string): value is MetricColorKey {
    return (METRIC_COLOR_KEYS as readonly string[]).includes(value);
}

// Overrides as stored, keeping only known metrics with a hex colour.
export function metricColorsFromStored(stored: unknown): MetricColorOverrides {
    if (!stored || typeof stored !== "object") return {};
    return Object.fromEntries(
        Object.entries(stored).filter(([key, value]) => isMetricColorKey(key) && typeof value === "string" && HEX.test(value))
    );
}

// A colour usable anywhere CSS is: a style, or an SVG stroke or fill.
export function metricColor(key: MetricColorKey): string {
    return `var(${metricColorVar(key)})`;
}

// A class that sets --tone to the metric's colour, for bg-tone-soft,
// text-tone-fg and friends where a class is easier than a style. Full class
// names so Tailwind can find them.
export const METRIC_TONE: Record<MetricColorKey, string> = {
    upload: "tone-upload",
    download: "tone-download",
    buffer: "tone-buffer",
    raw_buffer: "tone-raw-buffer",
    ratio: "tone-ratio",
    required_ratio: "tone-required-ratio",
    bonus_points: "tone-bonus-points",
    redeemable: "tone-redeemable",
    potential_upload: "tone-potential-upload",
    redeemable_tokens: "tone-redeemable-tokens",
    potential_tokens: "tone-potential-tokens",
    seeding: "tone-seeding",
    seedsize: "tone-seedsize",
    uploads: "tone-uploads",
    snatched: "tone-snatched",
    tokens: "tone-tokens",
    average_seedtime: "tone-average-seedtime",
    custom: "tone-custom",
};
