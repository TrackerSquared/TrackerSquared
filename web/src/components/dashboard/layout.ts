// The dashboard's layout: which widgets show, in what order, at what size.
// Pure data and functions, so it can be stored, checked and tested on its own.

export const WIDGET_IDS = ["trackerRail", "summary", "attention", "targets", "groupEvents", "automations", "movers", "fleetHistory"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

// Width on a 12-column grid at desktop: s = 4, m = 6, l = 8, full = 12.
export type WidgetSize = "s" | "m" | "l" | "full";
export const WIDGET_SIZES: readonly WidgetSize[] = ["s", "m", "l", "full"];

export interface WidgetPlacement {
  id: WidgetId;
  size: WidgetSize;
  hidden: boolean;
}

export type DashboardLayout = WidgetPlacement[];

export interface WidgetSpec {
  defaultSize: WidgetSize;
  // Height in grid rows for each size the widget can take. A size missing
  // here isn't offered. Heights are fixed so the grid packs neatly.
  rows: Partial<Record<WidgetSize, number>>;
}

export const WIDGET_SPECS: Record<WidgetId, WidgetSpec> = {
  trackerRail: { defaultSize: "full", rows: { m: 1, l: 1, full: 1 } },
  summary: { defaultSize: "m", rows: { s: 4, m: 4, l: 2, full: 2 } },
  attention: { defaultSize: "s", rows: { s: 4, m: 4, l: 4, full: 3 } },
  targets: { defaultSize: "s", rows: { s: 4, m: 4, l: 4, full: 3 } },
  groupEvents: { defaultSize: "m", rows: { s: 4, m: 4, l: 4, full: 3 } },
  automations: { defaultSize: "m", rows: { s: 4, m: 4, l: 4, full: 3 } },
  movers: { defaultSize: "s", rows: { s: 4, m: 4, l: 4, full: 3 } },
  fleetHistory: { defaultSize: "m", rows: { s: 4, m: 4, l: 4, full: 3 } },
};

// Packs into full rows on desktop: the rail, then summary beside the
// sparkline, three lists, and the two activity feeds.
export const DEFAULT_LAYOUT: DashboardLayout = [
  { id: "trackerRail", size: "full", hidden: false },
  { id: "summary", size: "m", hidden: false },
  { id: "fleetHistory", size: "m", hidden: false },
  { id: "attention", size: "s", hidden: false },
  { id: "movers", size: "s", hidden: false },
  { id: "targets", size: "s", hidden: false },
  { id: "groupEvents", size: "m", hidden: false },
  { id: "automations", size: "m", hidden: false },
];

export function allowedSizes(id: WidgetId): WidgetSize[] {
  return WIDGET_SIZES.filter((size) => WIDGET_SPECS[id].rows[size] !== undefined);
}

export function widgetRows(placement: WidgetPlacement): number {
  return WIDGET_SPECS[placement.id].rows[placement.size] ?? 1;
}

function isWidgetId(value: unknown): value is WidgetId {
  return typeof value === "string" && (WIDGET_IDS as readonly string[]).includes(value);
}

// Turns whatever was stored into a usable layout. Unknown widgets and repeats
// are dropped, a size the widget can't take becomes its default, and widgets
// added since the layout was saved go on the end.
export function reconcileLayout(stored: unknown): DashboardLayout {
  if (!Array.isArray(stored)) return DEFAULT_LAYOUT.map((p) => ({ ...p }));

  const seen = new Set<WidgetId>();
  const layout: DashboardLayout = [];
  for (const entry of stored) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, size, hidden } = entry as Record<string, unknown>;
    if (!isWidgetId(id) || seen.has(id)) continue;
    seen.add(id);
    const validSize = allowedSizes(id).includes(size as WidgetSize) ? (size as WidgetSize) : WIDGET_SPECS[id].defaultSize;
    layout.push({ id, size: validSize, hidden: hidden === true });
  }

  for (const placement of DEFAULT_LAYOUT) {
    if (!seen.has(placement.id)) layout.push({ ...placement });
  }
  return layout;
}

// Edits made in edit mode. Each returns a new layout and leaves the old one
// alone; an id or size that doesn't apply leaves the layout as it was.

// Moves a widget to where another one is, shifting the rest along.
export function moveWidget(layout: DashboardLayout, id: WidgetId, overId: WidgetId): DashboardLayout {
  const from = layout.findIndex((p) => p.id === id);
  const to = layout.findIndex((p) => p.id === overId);
  if (from < 0 || to < 0 || from === to) return layout;
  const next = [...layout];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function resizeWidget(layout: DashboardLayout, id: WidgetId, size: WidgetSize): DashboardLayout {
  if (!allowedSizes(id).includes(size)) return layout;
  return layout.map((p) => (p.id === id ? { ...p, size } : p));
}

export function hideWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  return layout.map((p) => (p.id === id ? { ...p, hidden: true } : p));
}

// Shows a hidden widget again, at the end so it's easy to find.
export function showWidget(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  const placement = layout.find((p) => p.id === id);
  if (!placement) return layout;
  return [...layout.filter((p) => p.id !== id), { ...placement, hidden: false }];
}
