// Heroicons v2 24px outline set (MIT, see assets/metric-icons/LICENSE), keyed
// by file name. The same files are embedded in the Go binary to check the
// icon names definitions use. Load this module with a dynamic import() so the
// icons stay out of the main bundle.
const files = import.meta.glob<string>("../assets/metric-icons/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
});

export const METRIC_ICONS: Record<string, string> = Object.fromEntries(
    Object.entries(files).map(([path, svg]) => [path.slice(path.lastIndexOf("/") + 1, -".svg".length), svg]),
);

export const METRIC_ICON_NAMES: string[] = Object.keys(METRIC_ICONS).sort();
