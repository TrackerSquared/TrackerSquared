// Checks text contrast in every theme: works out each colour role from the
// theme CSS (the same files index.css imports, in the same order), then
// measures the pairs the app actually draws, such as body text on a card or
// text on a solid button. Run with `npm run contrast`.
//
// A pair passes if it meets its WCAG ratio, or a lower floor where the app's
// original colours already went below it (see FLOORS). It also checks the status colours (accent,
// success, warning, danger, stale) are far enough apart to tell from each
// other. Exits 1 if anything fails.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { THEMES } from "../src/themes/themes.ts";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

// --- Reading the CSS -------------------------------------------------------

interface Rule {
    theme: string | null; // null: every theme ([data-theme])
    // Which scheme the rule is for: .dark, :not(.dark), or both.
    scheme: "dark" | "light" | "both";
    order: number;
    decls: Map<string, string>;
}

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function themeRules(): Rule[] {
    const index = readFileSync(join(SRC, "index.css"), "utf8");
    const files = [...index.matchAll(/@import\s+"\.\/(themes\/[^"]+\.css)"/g)].map((m) => m[1]);
    const rules: Rule[] = [];
    for (const file of files) {
        const css = stripComments(readFileSync(join(SRC, file), "utf8"));
        for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
            const sel = selector.trim();
            const m = sel.match(/^\[data-theme(?:="([^"]+)")?\](\.dark|:not\(\.dark\))?$/);
            if (!m) continue;
            const decls = new Map<string, string>();
            for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) decls.set(name, value.trim());
            const scheme = m[2] === ".dark" ? "dark" : m[2] ? "light" : "both";
            rules.push({ theme: m[1] ?? null, scheme, order: rules.length, decls });
        }
    }
    return rules;
}

// Tailwind's palette, for themes that use var(--color-slate-500) and friends.
function tailwindPalette(): Map<string, string> {
    const css = readFileSync(join(SRC, "..", "node_modules", "tailwindcss", "theme.css"), "utf8");
    return new Map([...css.matchAll(/(--color-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

// The custom properties an element with this theme and scheme ends up with:
// matching rules sorted by specificity (.dark and :not(.dark) add a class)
// then order.
function variablesFor(rules: Rule[], palette: Map<string, string>, theme: string, dark: boolean): Map<string, string> {
    const vars = new Map(palette);
    const matching = rules
        .filter((r) => (r.theme === null || r.theme === theme) && (r.scheme === "both" || (r.scheme === "dark") === dark))
        .sort((a, b) => Number(a.scheme !== "both") - Number(b.scheme !== "both") || a.order - b.order);
    for (const r of matching) for (const [k, v] of r.decls) vars.set(k, v);
    return vars;
}

// --- Colours -----------------------------------------------------------------

// Oklab with alpha, which is what color-mix(in oklab) works in.
interface Lab {
    L: number;
    a: number;
    b: number;
    alpha: number;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp = (c: number) => Math.min(1, Math.max(0, c));

function srgbToLab(r: number, g: number, b: number, alpha = 1): Lab {
    const [lr, lg, lb] = [r, g, b].map(toLinear);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363295053 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return {
        L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        alpha,
    };
}

function labToSrgb({ L, a, b }: Lab): [number, number, number] {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((c) => clamp(fromLinear(c))) as [number, number, number];
}

// color-mix(in oklab, a p, b q), mixing premultiplied by alpha as CSS does.
function mix(x: Lab, p: number, y: Lab, q: number): Lab {
    const total = p + q;
    const [wx, wy] = [p / total, q / total];
    const alpha = x.alpha * wx + y.alpha * wy;
    // Percentages adding up to under 100% make the result that much transparent.
    const scale = total < 100 ? total / 100 : 1;
    if (alpha === 0) return { L: 0, a: 0, b: 0, alpha: 0 };
    const ch = (k: "L" | "a" | "b") => (x[k] * x.alpha * wx + y[k] * y.alpha * wy) / alpha;
    return { L: ch("L"), a: ch("a"), b: ch("b"), alpha: alpha * scale };
}

// Splits on commas that aren't inside brackets.
function splitArgs(s: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < s.length; i++) {
        if (s[i] === "(") depth++;
        else if (s[i] === ")") depth--;
        else if (s[i] === "," && depth === 0) {
            out.push(s.slice(start, i).trim());
            start = i + 1;
        }
    }
    out.push(s.slice(start).trim());
    return out;
}

// "var(--x) 12%" -> ["var(--x)", 12]
function withPercent(arg: string): [string, number | null] {
    const m = arg.match(/^(.*\S)\s+([\d.]+)%$/);
    return m ? [m[1], Number(m[2])] : [arg, null];
}

function inner(value: string, name: string): string {
    return value.slice(name.length + 1, value.lastIndexOf(")"));
}

function parse(value: string, vars: Map<string, string>, seen: string[] = []): Lab {
    const v = value.trim();
    if (v === "transparent") return { L: 0, a: 0, b: 0, alpha: 0 };
    if (v === "black") return srgbToLab(0, 0, 0);
    if (v === "white") return srgbToLab(1, 1, 1);
    if (v.startsWith("var(")) {
        const [name, fallback] = splitArgs(inner(v, "var"));
        if (seen.includes(name)) throw new Error(`cycle: ${[...seen, name].join(" -> ")}`);
        const next = vars.get(name) ?? fallback;
        if (next === undefined) throw new Error(`undefined variable ${name}`);
        return parse(next, vars, [...seen, name]);
    }
    if (v.startsWith("#")) {
        let hex = v.slice(1);
        if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
        const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
        return srgbToLab(n(0), n(2), n(4), hex.length === 8 ? n(6) : 1);
    }
    if (v.startsWith("rgb(")) {
        const [rgb, alpha] = inner(v, "rgb").split("/");
        const [r, g, b] = rgb.trim().split(/\s+/).map((c) => Number(c) / 255);
        return srgbToLab(r, g, b, alpha ? Number(alpha) : 1);
    }
    if (v.startsWith("oklch(")) {
        const [lch, alpha] = inner(v, "oklch").split("/");
        const [Ls, C, h] = lch.trim().split(/\s+/);
        const L = Ls.endsWith("%") ? Number(Ls.slice(0, -1)) / 100 : Number(Ls);
        const rad = (Number(h) * Math.PI) / 180;
        return { L, a: Number(C) * Math.cos(rad), b: Number(C) * Math.sin(rad), alpha: alpha ? Number(alpha) : 1 };
    }
    if (v.startsWith("color-mix(")) {
        const [space, first, second] = splitArgs(inner(v, "color-mix"));
        if (space !== "in oklab") throw new Error(`unsupported ${space}`);
        const [x, p] = withPercent(first);
        const [y, q] = withPercent(second);
        const pp = p ?? (q === null ? 50 : 100 - q);
        const qq = q ?? 100 - pp;
        return mix(parse(x, vars, seen), pp, parse(y, vars, seen), qq);
    }
    if (v.startsWith("--alpha(")) {
        // Tailwind's --alpha(colour / p%): the colour at p% opacity.
        const [color, pct] = inner(v, "--alpha").split("/");
        const p = Number(pct.trim().replace("%", ""));
        return mix(parse(color, vars, seen), p, { L: 0, a: 0, b: 0, alpha: 0 }, 100 - p);
    }
    throw new Error(`can't read colour ${v}`);
}

// A stack of layers, top first, flattened onto the bottom one as the browser
// paints them (alpha blending in sRGB).
function flatten(layers: Lab[]): [number, number, number] {
    let out = labToSrgb(layers[layers.length - 1]);
    for (let i = layers.length - 2; i >= 0; i--) {
        const top = labToSrgb(layers[i]);
        const a = layers[i].alpha;
        out = out.map((c, k) => top[k] * a + c * (1 - a)) as [number, number, number];
    }
    return out;
}

const luminance = ([r, g, b]: [number, number, number]) =>
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

function ratio(fg: [number, number, number], bg: [number, number, number]): number {
    const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

// --- The pairs -----------------------------------------------------------------

interface Pair {
    label: string;
    fg: string;
    // What the text sits on, top layer first; every stack ends on an opaque one.
    bg: string[];
    min: number;
}

const PAIRS: Pair[] = [
    { label: "fg on surface", fg: "fg", bg: ["surface"], min: 4.5 },
    { label: "fg on canvas", fg: "fg", bg: ["canvas"], min: 4.5 },
    { label: "fg-secondary on surface", fg: "fg-secondary", bg: ["surface"], min: 4.5 },
    { label: "fg-muted on surface", fg: "fg-muted", bg: ["surface"], min: 4.5 },
    { label: "fg-muted on muted", fg: "fg-muted", bg: ["muted", "surface"], min: 4.5 },
    { label: "fg-subtle on surface", fg: "fg-subtle", bg: ["surface"], min: 3 },
    { label: "on-inverse on inverse", fg: "on-inverse", bg: ["inverse", "surface"], min: 4.5 },
    ...["accent", "success", "warning", "danger", "stale"].flatMap((role) => [
        { label: `${role}-fg on surface`, fg: `${role}-fg`, bg: ["surface"], min: 4.5 },
        { label: `${role}-strong on ${role}-soft`, fg: `${role}-strong`, bg: [`${role}-soft`, "surface"], min: 4.5 },
    ]),
    ...["accent", "success", "warning", "danger"].map((role) => ({
        label: `on-solid on ${role}`,
        fg: "on-solid",
        bg: [role, "surface"],
        min: 4.5,
    })),
];

// Pairs the app's original look (slate and blue, before themes) shipped below
// the WCAG ratio, and the ratio it had. A theme only has to match these, so
// presets aren't held to a higher bar than the app has always had.
const FLOORS: Record<"light" | "dark", Record<string, number>> = {
    light: {
        "fg-muted on muted": 4.35,
        "fg-subtle on surface": 2.63,
        "success-fg on surface": 3.67,
        "warning-fg on surface": 3.19,
        "stale-fg on surface": 1.91,
        "on-solid on success": 3.67,
        "on-solid on warning": 2.15,
    },
    dark: {
        "on-solid on success": 3.67,
        "on-solid on warning": 2.15,
    },
};

// --- Running it ----------------------------------------------------------------

const rules = themeRules();
const palette = tailwindPalette();

function measure(theme: string, dark: boolean): Map<string, number> {
    const vars = variablesFor(rules, palette, theme, dark);
    const color = (name: string) => parse(`var(--${name})`, vars);
    return new Map(PAIRS.map((p) => [p.label, ratio(flatten([color(p.fg), color("surface")]), flatten([...p.bg.map(color)]))]));
}

// The status colours have to stay tellable apart: warning from danger, stale
// from warning and so on. Distance is in Oklab, where 0.1 is a clear step.
const STATUS_ROLES = ["accent", "success", "warning", "danger", "stale"];
const MIN_STATUS_DISTANCE = 0.08;

function closestStatusPair(theme: string, dark: boolean): { pair: string; distance: number } {
    const vars = variablesFor(rules, palette, theme, dark);
    const lab = STATUS_ROLES.map((role) => srgbToLab(...flatten([parse(`var(--${role})`, vars)])));
    let best = { pair: "", distance: Infinity };
    for (let i = 0; i < lab.length; i++)
        for (let j = i + 1; j < lab.length; j++) {
            const d = Math.hypot(lab[i].L - lab[j].L, lab[i].a - lab[j].a, lab[i].b - lab[j].b);
            if (d < best.distance) best = { pair: `${STATUS_ROLES[i]} / ${STATUS_ROLES[j]}`, distance: d };
        }
    return best;
}

let failures = 0;
for (const scheme of ["light", "dark"] as const) {
    for (const theme of THEMES) {
        if (theme.darkOnly && scheme === "light") continue;
        const results = measure(theme.id, scheme === "dark");
        console.log(`\n${theme.label} (${scheme})`);
        for (const p of PAIRS) {
            const r = results.get(p.label)!;
            const floor = FLOORS[scheme][p.label];
            const meets = r >= p.min;
            const aboveFloor = floor !== undefined && r >= floor - 0.01;
            const mark = meets ? "  ok" : aboveFloor ? "  ~ " : "FAIL";
            if (!meets && !aboveFloor) failures++;
            const note = meets
                ? ""
                : aboveFloor
                  ? `  (below ${p.min}, floor ${floor})`
                  : `  (needs ${p.min}${floor !== undefined ? ` or the floor ${floor}` : ""})`;
            console.log(`  ${mark}  ${p.label.padEnd(30)} ${r.toFixed(2).padStart(5)}${note}`);
        }
        const closest = closestStatusPair(theme.id, scheme === "dark");
        const apart = closest.distance >= MIN_STATUS_DISTANCE;
        if (!apart) failures++;
        console.log(`  ${apart ? "  ok" : "FAIL"}  ${"closest status colours".padEnd(30)} ${closest.distance.toFixed(2).padStart(5)}  (${closest.pair}${apart ? "" : `, needs ${MIN_STATUS_DISTANCE}`})`);
    }
}

console.log(failures ? `\n${failures} failing pair(s)` : "\nAll pairs pass");
process.exit(failures ? 1 : 0);
