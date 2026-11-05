import { tileHeightPx, type GridSize } from "./layout.ts";

// How the tracker rail lays itself out for a tile size.
//
// Short tiles are a segmented strip: one tile split into square cells, one
// per tracker icon, in the chosen order. The strip is only
// as long as the trackers it shows, however much room the widget has, and
// shows only as many as fit whole. No arrows and no "more": the order in
// Customise decides which come first.
//
// Bigger tiles are a grid of cards. One more grid row of height gives one
// more row of cards, and the rows stretch to fill the tile exactly. Once
// every tracker fits, extra height makes the cards taller and they show more
// about each tracker; past the point where they show everything, the tile
// can't grow (railFitRows). A grid that can't fit them all slides sideways,
// one column of cards at a time, round and round (sliderColumns).

export type RailShape = "strip" | "grid";

// Short tiles are a strip; the rest a grid.
export function railShape(size: GridSize): RailShape {
  return size.h < 3 ? "strip" : "grid";
}

// The strip's border, and the divider between its cells (px).
export const STRIP_BORDER_PX = 1;
export const STRIP_DIVIDER_PX = 1;

export interface StripLayout {
  // Each cell's side: the strip's full height inside its border.
  cellPx: number;
  shown: number;
}

// The segmented strip for a widget `widthPx` by `heightPx` holding `count`
// trackers. Cells are square and fill the strip's height, and as many whole
// cells as fit its width show, at least one.
export function stripLayout(widthPx: number, heightPx: number, count: number): StripLayout {
  const cellPx = Math.max(0, heightPx - 2 * STRIP_BORDER_PX);
  const length = widthPx - 2 * STRIP_BORDER_PX;
  const fits = cellPx > 0 ? Math.floor((length + STRIP_DIVIDER_PX) / (cellPx + STRIP_DIVIDER_PX)) : 0;
  return { cellPx, shown: Math.min(count, Math.max(1, fits)) };
}

// Grid: the tile's header and padding (px), and the gap between cards.
export const GRID_CHROME_PX = 45 + 24;
export const GRID_GAP_PX = 8;

// Cards per row: each card takes about two grid columns.
export function gridColumns(w: number): number {
  return Math.max(1, Math.floor(w / 2));
}

// What a card shows at a height (px), from least to most:
// - compact: icon and name on one line;
// - status: plus a line of health and data age;
// - full: health and data age on their own lines;
// - stats: plus ratio and buffer change.
export type CardDetail = "compact" | "status" | "full" | "stats";

export const CARD_DETAIL_MIN_PX: Record<CardDetail, number> = { compact: 0, status: 56, full: 72, stats: 92 };

export function cardDetail(cardPx: number): CardDetail {
  if (cardPx >= CARD_DETAIL_MIN_PX.stats) return "stats";
  if (cardPx >= CARD_DETAIL_MIN_PX.full) return "full";
  if (cardPx >= CARD_DETAIL_MIN_PX.status) return "status";
  return "compact";
}

export interface RailGrid {
  cols: number;
  // Card rows on a page, and how many trackers that is.
  rows: number;
  perPage: number;
  // Each card's height once the rows stretch to fill the tile.
  cardPx: number;
}

// The grid for a tile holding `count` trackers. A tile `h` rows tall has room
// for h - 2 card rows; it uses only as many as the trackers need, and those
// stretch.
export function railGrid(size: GridSize, count: number): RailGrid {
  const cols = gridColumns(size.w);
  const needed = Math.max(1, Math.ceil(count / cols));
  const rows = Math.min(needed, Math.max(1, size.h - 2));
  const body = tileHeightPx(size.h) - GRID_CHROME_PX;
  return { cols, rows, perPage: rows * cols, cardPx: (body - GRID_GAP_PX * (rows - 1)) / rows };
}

// The tallest the rail is worth being at a width: in a grid, every tracker
// on one page with cards tall enough to show everything. Within [minH, maxH].
export function railFitRows(w: number, count: number, minH: number, maxH: number): number {
  for (let h = Math.max(minH, 3); h <= maxH; h++) {
    const size = { w, h };
    const grid = railGrid(size, count);
    if (grid.perPage >= count && cardDetail(grid.cardPx) === "stats") return h;
  }
  return maxH;
}

// The columns of a sliding grid: `visible` columns of `rows` items each, plus
// one either side to slide in from, filled down then across from item
// `offset * rows`, wrapping round the list so there's never a gap. Needs more
// items than fit, which is when the grid slides.
export function sliderColumns<T>(items: T[], offset: number, rows: number, visible: number): T[][] {
  const n = items.length;
  const columns: T[][] = [];
  for (let c = -1; c <= visible; c++) {
    const column: T[] = [];
    for (let r = 0; r < rows; r++) {
      const i = (((offset + c) * rows + r) % n + n) % n;
      column.push(items[i]);
    }
    columns.push(column);
  }
  return columns;
}
