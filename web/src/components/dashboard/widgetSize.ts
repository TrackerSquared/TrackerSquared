import { GRID_GAP, tileHeightPx, type GridSize } from "./layout.ts";

// Helpers for widgets choosing what to show from their size in grid units.

// Whether a tile is at least this wide and/or tall.
export function atLeast(size: GridSize, min: { w?: number; h?: number }): boolean {
  return (min.w === undefined || size.w >= min.w) && (min.h === undefined || size.h >= min.h);
}

// How many list rows of `rowPx` fit in a tile `h` rows tall once `chromePx`
// (header, padding) is taken off. Always at least one.
export function listCapacity(h: number, rowPx: number, chromePx: number): number {
  return Math.max(1, Math.floor((tileHeightPx(h) - chromePx) / rowPx));
}

// How many blocks of at least `blockPx`, with the grid's gap between them,
// fit in a tile `h` rows tall. Always at least one.
export function blocksThatFit(h: number, blockPx: number): number {
  return Math.max(1, Math.floor((tileHeightPx(h) + GRID_GAP) / (blockPx + GRID_GAP)));
}

// Lists. A DashboardTile's header is this tall; below it, a list gets one
// row per grid row of height, so each row of height adds one item. Rows are
// the same height however many items there are: a short list sits at the top
// with blank rows below, and never scrolls.
export const TILE_HEADER_PX = 45;

export interface ListFit {
  // Items to show: as many as fit, one per row.
  shown: number;
  // Rows to lay out: always the tile's full capacity.
  slots: number;
}

export function fitList(h: number, count: number): ListFit {
  const capacity = Math.max(1, h - 1);
  return { shown: Math.min(count, capacity), slots: capacity };
}

// Each row's height in a list of `slots` rows filling a tile `h` rows tall.
export function listRowPx(h: number, slots: number): number {
  return (tileHeightPx(h) - TILE_HEADER_PX) / Math.max(1, slots);
}

// Short tiles. Below five rows a list is too cramped to read, so list widgets
// show a row of key figures instead (StatCards).
export function showsStatCards(size: GridSize): boolean {
  return size.h < 5;
}

// How many figures a tile this many columns wide shows: one per two columns.
export function statCardCount(w: number, available: number): number {
  return Math.max(1, Math.min(available, Math.floor(w / 2)));
}
