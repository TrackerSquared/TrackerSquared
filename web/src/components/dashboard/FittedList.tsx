import type { ReactNode } from "react";
import { fitList, listRowPx } from "./widgetSize";

// A list that fills the tile's height with one row per grid row, showing as
// many items as fit. The tile's header links to the full list. Lists side by
// side pass the same `rowsFor` (the longest list's length) so their rows
// line up.
export function FittedList<T>({
  items,
  h,
  rowsFor = items.length,
  render,
}: {
  items: T[];
  h: number;
  rowsFor?: number;
  render: (item: T, rowPx: number) => ReactNode;
}) {
  const fit = { ...fitList(h, rowsFor), shown: fitList(h, items.length).shown };
  const rowPx = listRowPx(h, fit.slots);
  return (
    <ul className="grid grid-cols-1 h-full divide-y divide-slate-100 dark:divide-slate-800" style={{ gridTemplateRows: `repeat(${fit.slots}, minmax(0, 1fr))` }}>
      {items.slice(0, fit.shown).map((item, i) => (
        <li key={i} className="min-h-0 min-w-0 flex items-center px-3.5">
          {render(item, rowPx)}
        </li>
      ))}
    </ul>
  );
}
