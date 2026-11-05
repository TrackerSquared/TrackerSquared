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
