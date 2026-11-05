// How many cards share a row: n cards in as few rows as `perRow` allows,
// spread as evenly as possible with the fuller rows first. 7 at 5 per row is
// [4, 3], never [5, 2], so no card sits much wider than the rest.
export function balancedRowSizes(n: number, perRow: number): number[] {
  if (n <= 0) return [];
  const cols = Math.max(1, perRow);
  const rows = Math.ceil(n / cols);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}
