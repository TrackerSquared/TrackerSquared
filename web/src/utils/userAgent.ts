// A short label for a raw User-Agent, e.g. "Firefox on Linux". Userscript keys
// record the UA of the browser that made them, and the full string is too long
// to scan in a list.

// Order matters: Edge and Opera also claim Chrome, and Chrome also claims Safari.
const BROWSERS: [RegExp, string][] = [
    [/\bEdg(e|A|iOS)?\//, "Edge"],
    [/\b(OPR|Opera)\//, "Opera"],
    [/\b(Firefox|FxiOS)\//, "Firefox"],
    [/\b(Chrome|CriOS|Chromium)\//, "Chrome"],
    [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

// Android and ChromeOS also claim Linux, and iOS claims "like Mac OS X".
const SYSTEMS: [RegExp, string][] = [
    [/\bAndroid\b/, "Android"],
    [/\b(iPhone|iPad|iPod)\b/, "iOS"],
    [/\bCrOS\b/, "ChromeOS"],
    [/\bWindows\b/, "Windows"],
    [/\b(Macintosh|Mac OS X)\b/, "macOS"],
    [/\bLinux\b/, "Linux"],
];

function firstMatch(ua: string, table: [RegExp, string][]): string | null {
    return table.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
}

export function describeUserAgent(ua: string | undefined): string {
    if (!ua?.trim()) return "Unknown device";
    const browser = firstMatch(ua, BROWSERS);
    const system = firstMatch(ua, SYSTEMS);
    if (browser && system) return `${browser} on ${system}`;
    if (browser) return browser;
    if (system) return `Browser on ${system}`;
    return "Unknown browser";
}
