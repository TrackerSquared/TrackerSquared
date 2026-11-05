import type { HTMLAttributes, KeyboardEvent } from "react";

// A metric card that adds its metric to the history chart when clicked.
export interface ChartSelection {
  selected: boolean;
  onToggle: () => void;
}

// Full class names so Tailwind can find them. The ring is the card's "on the
// chart" state, in the colour of its line.
export const SELECTED_RING = {
  emerald: "ring-2 ring-emerald-500/70",
  indigo: "ring-2 ring-indigo-500/70",
  sky: "ring-2 ring-sky-500/70",
  purple: "ring-2 ring-purple-500/70",
  amber: "ring-2 ring-amber-500/70",
  teal: "ring-2 ring-teal-500/70",
  cyan: "ring-2 ring-cyan-500/70",
  violet: "ring-2 ring-violet-500/70",
  rose: "ring-2 ring-rose-500/70",
  fuchsia: "ring-2 ring-fuchsia-500/70",
} as const;

export type SelectableTone = keyof typeof SELECTED_RING;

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

// Classes for a selectable card: pointer and focus ring always, the coloured
// ring when it's on the chart.
export function selectableClass(selection: ChartSelection | undefined, tone: SelectableTone): string {
  if (!selection) return "";
  return `cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-2 ${
    selection.selected ? `${SELECTED_RING[tone]} border-transparent!` : ""
  }`;
}
