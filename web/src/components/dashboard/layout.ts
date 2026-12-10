// The dashboard's layout: where each widget sits on the grid and how big it
// is. Pure data and functions, so it can be stored, checked and tested alone.

export const GRID_COLS = 12;
// One grid row is ROW_HEIGHT tall with GRID_GAP between rows and columns.
export const ROW_HEIGHT = 32;
export const GRID_GAP = 16;

// A size in grid units: columns wide, rows tall.
export interface GridSize {
  w: number;
  h: number;
}

export interface WidgetSizeSpec {
  min: GridSize;
  max: GridSize;
  default: GridSize;
}

// Every widget and the sizes it can take. Adding a widget starts here; the
// registry then has to describe it, which TypeScript enforces.
export const WIDGET_SPECS = {
  trackerRail: { min: { w: 2, h: 2 }, max: { w: 12, h: 24 }, default: { w: 12, h: 2 } },
  summary: { min: { w: 3, h: 3 }, max: { w: 12, h: 9 }, default: { w: 6, h: 7 } },
  fleetHistory: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 6, h: 7 } },
  attention: { min: { w: 3, h: 3 }, max: { w: 8, h: 12 }, default: { w: 4, h: 7 } },
  movers: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 4, h: 7 } },
  targets: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 4, h: 7 } },
  groupEvents: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 6, h: 7 } },
  freeleech: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 3, h: 7 } },
  automations: { min: { w: 3, h: 3 }, max: { w: 12, h: 12 }, default: { w: 3, h: 7 } },
} satisfies Record<string, WidgetSizeSpec>;

export type WidgetId = keyof typeof WIDGET_SPECS;
export const WIDGET_IDS = Object.keys(WIDGET_SPECS) as WidgetId[];

export interface WidgetPlacement {
  id: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden: boolean;
  // The widget's own settings, e.g. which metrics it shows. Each widget checks
  // what it finds here itself, so this is only known to be an object.
  options?: Record<string, unknown>;
}

export type DashboardLayout = WidgetPlacement[];

const place = (id: WidgetId, x: number, y: number): WidgetPlacement => ({ id, x, y, ...WIDGET_SPECS[id].default, hidden: false });

// The rail across the top, then summary beside the sparkline, three lists,
// and the three activity feeds.
export const DEFAULT_LAYOUT: DashboardLayout = [
  place("trackerRail", 0, 0),
  place("summary", 0, 2),
  place("fleetHistory", 6, 2),
  place("attention", 0, 9),
  place("movers", 4, 9),
  place("targets", 8, 9),
  place("groupEvents", 0, 16),
  place("freeleech", 6, 16),
  place("automations", 9, 16),
];

function isWidgetId(value: unknown): value is WidgetId {
  return typeof value === "string" && Object.hasOwn(WIDGET_SPECS, value);
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const isGridNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// The first free row below everything placed.
function bottom(layout: DashboardLayout): number {
  return layout.reduce((max, p) => Math.max(max, p.y + p.h), 0);
}

// Turns whatever was stored into a usable layout. Unknown widgets, repeats
// and entries without grid numbers are dropped; sizes are kept within the
// widget's limits and positions within the grid; widgets missing from the
// stored layout go at the bottom at their default size. A layout saved before
// the grid had positions gives the default layout.
export function reconcileLayout(stored: unknown): DashboardLayout {
  if (!Array.isArray(stored)) return DEFAULT_LAYOUT.map((p) => ({ ...p }));
  const isOldFormat = stored.some((e) => typeof e === "object" && e !== null && "size" in e && !("x" in e));
  if (isOldFormat) return DEFAULT_LAYOUT.map((p) => ({ ...p }));

  const seen = new Set<WidgetId>();
  const layout: DashboardLayout = [];
  for (const entry of stored) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, x, y, w, h, hidden, options } = entry as Record<string, unknown>;
    if (!isWidgetId(id) || seen.has(id)) continue;
    if (!isGridNumber(x) || !isGridNumber(y) || !isGridNumber(w) || !isGridNumber(h)) continue;
    seen.add(id);
    const { min, max } = WIDGET_SPECS[id];
    const width = clamp(Math.round(w), min.w, max.w);
    const placement: WidgetPlacement = {
      id,
      x: clamp(Math.round(x), 0, GRID_COLS - width),
      y: Math.max(0, Math.round(y)),
      w: width,
      h: clamp(Math.round(h), min.h, max.h),
      hidden: hidden === true,
    };
    if (isPlainObject(options)) placement.options = { ...options };
    layout.push(placement);
  }

  for (const id of WIDGET_IDS) {
    if (seen.has(id)) continue;
    layout.push({ id, x: 0, y: bottom(layout), ...WIDGET_SPECS[id].default, hidden: false });
  }
  return layout;
}

// What the grid reports back after a drag or resize.
export interface GridItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Copies the grid's positions into the layout, leaving hidden widgets as they
// are. Gives back the same layout when nothing moved, so callers can skip
// saving.
export function applyGridChange(layout: DashboardLayout, items: readonly GridItem[]): DashboardLayout {
  const byId = new Map(items.map((item) => [item.i, item]));
  let changed = false;
  const next = layout.map((p) => {
    const item = byId.get(p.id);
    if (p.hidden || !item) return p;
    if (item.x === p.x && item.y === p.y && item.w === p.w && item.h === p.h) return p;
    changed = true;
    return { ...p, x: item.x, y: item.y, w: item.w, h: item.h };
  });
  return changed ? next : layout;
}

export function setWidgetOptions(layout: DashboardLayout, id: WidgetId, options: Record<string, unknown>): DashboardLayout {
  return layout.map((p) => (p.id === id ? { ...p, options } : p));
}

export function hideWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  return layout.map((p) => (p.id === id ? { ...p, hidden: true } : p));
}

// Shows a hidden widget again at the bottom, at the size it last had.
export function showWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  const y = bottom(layout.filter((p) => !p.hidden));
  return layout.map((p) => (p.id === id && p.hidden ? { ...p, x: 0, y, hidden: false } : p));
}

// Visible widgets top to bottom, then left to right: the order they stack in
// on a narrow screen.
export function stackOrder(layout: DashboardLayout): WidgetPlacement[] {
  return layout.filter((p) => !p.hidden).sort((a, b) => a.y - b.y || a.x - b.x);
}

// A tile's height in pixels for a height in rows.
export function tileHeightPx(h: number): number {
  return h * ROW_HEIGHT + (h - 1) * GRID_GAP;
}
