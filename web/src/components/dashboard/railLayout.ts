import { tileHeightPx, type GridSize } from "./layout.ts";

// How the tracker rail lays itself out for a tile size. The rule throughout:
// one more grid row of height gives one more row of trackers, and whatever
// rows are showing stretch to fill the tile exactly, so there's never a gap
// at the bottom and nothing is cut off. Once every tracker fits, extra height
// makes grid cards taller and they show more about each tracker; past the
// point where they show everything, the tile can't grow (railFitRows).
//
// A column shows the first trackers that fit, in the chosen order. A grid
// that can't fit them all slides sideways, one column of cards at a time,
// round and round (sliderColumns).

export type RailShape = "strip" | "column" | "grid";

// Short tiles are a sideways strip; tall narrow ones a column; the rest a grid.
export function railShape(size: GridSize): RailShape {
  if (size.h < 3) return "strip";
  if (size.w <= 3) return "column";
  return "grid";
}

// Short strips and one-wide columns have no tile around them: each tracker
// is a card of its own, like the summary cards, with nothing else.
export function railIsDistinct(size: GridSize): boolean {
  return railShape(size) === "strip" || size.w <= 1;
}

// A strip of square icon cards, STRIP_CARD_PX across and DISTINCT_GAP_PX
// apart, like a distinct column's turned on its side. When they don't all fit
// it becomes an endless carousel with an arrow either side (each
// STRIP_ARROW_PX including its gap), showing as many whole cards as fit
// between them.
export const STRIP_CARD_PX = 44;
export const STRIP_ARROW_PX = 28 + 8;

export function stripLayout(widthPx: number, cardPx: number, count: number): { slides: boolean; visible: number } {
  const fits = (space: number) => Math.max(1, Math.floor((space + DISTINCT_GAP_PX) / (cardPx + DISTINCT_GAP_PX)));
  if (fits(widthPx) >= count) return { slides: false, visible: count };
  return { slides: true, visible: Math.min(count - 1, fits(widthPx - 2 * STRIP_ARROW_PX)) };
}

// A distinct column has no padding, and 4px between its cards, which keeps
// them between 40px and 44px tall.
export const DISTINCT_GAP_PX = 4;

// Column: one chip per grid row. They stretch to share the space, inside 8px
// of padding with 6px between, which keeps them between 33px and 41px tall.
export const COLUMN_PADDING_PX = 8;
export const COLUMN_GAP_PX = 6;
export function columnCapacity(h: number): number {
  return Math.max(1, h);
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

// Trackers on one page. The strip scrolls sideways, so it never runs out.
export function railCapacity(size: GridSize, count: number): number {
  switch (railShape(size)) {
    case "strip":
      return Infinity;
    case "column":
      return columnCapacity(size.h);
    case "grid":
      return railGrid(size, count).perPage;
  }
}

// The tallest the rail is worth being at a width: every tracker on one page,
// and in a grid, cards tall enough to show everything. Within [minH, maxH].
export function railFitRows(w: number, count: number, minH: number, maxH: number): number {
  for (let h = Math.max(minH, 3); h <= maxH; h++) {
    const size = { w, h };
    if (railShape(size) === "column") {
      if (columnCapacity(h) >= count) return h;
      continue;
    }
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
