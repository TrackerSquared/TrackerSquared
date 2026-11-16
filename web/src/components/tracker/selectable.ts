import type { HTMLAttributes, KeyboardEvent } from "react";

// A metric card that adds its metric to the history chart when clicked.
export interface ChartSelection {
  selected: boolean;
  onToggle: () => void;
}

// Props that make a card behave as a toggle button. The cards hold their own
// layout (and sometimes a note), so they stay divs with a button role rather
// than becoming <button>s.
export function selectableProps(selection: ChartSelection | undefined, label: string): HTMLAttributes<HTMLElement> {
  if (!selection) return {};
  return {
    role: "button",
    tabIndex: 0,
    "aria-pressed": selection.selected,
    title: selection.selected ? `Remove ${label} from the chart` : `Show ${label} on the chart`,
    onClick: selection.onToggle,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selection.onToggle();
      }
    },
  };
}

// Classes for a selectable card: pointer and focus ring always, and a ring in
// the card's --tone (the colour of its line) when it's on the chart.
export function selectableClass(selection: ChartSelection | undefined): string {
  if (!selection) return "";
  return `cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 ${
    selection.selected ? "ring-2 ring-tone/70 border-transparent!" : ""
  }`;
}
