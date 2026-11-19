import type { ReactNode } from "react";
import { fitList } from "./widgetSize";

// A list with one row per grid row of the tile's height, showing as many
// items as fit. Rows keep their height when there are fewer items, leaving
// blank space below. The tile's header links to the full list.
export function FittedList<T>({ items, h, render }: { items: T[]; h: number; render: (item: T) => ReactNode }) {
  const fit = fitList(h, items.length);
  return (
    <ul className="grid grid-cols-1 h-full divide-y divide-line-subtle" style={{ gridTemplateRows: `repeat(${fit.slots}, minmax(0, 1fr))` }}>
      {items.slice(0, fit.shown).map((item, i) => (
        <li key={i} className="min-h-0 min-w-0 flex items-center px-3.5">
          {render(item)}
        </li>
      ))}
    </ul>
  );
}
