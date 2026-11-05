import type { ComponentType } from "react";
import type { WidgetId, WidgetSize } from "./layout";
import type { WidgetProps } from "./types";
import { SummaryCards } from "./SummaryCards";
import { TrackerRail } from "./TrackerRail";
import { AttentionWidget } from "./AttentionWidget";
import { TargetsWidget } from "./TargetsWidget";
import { GroupEventsWidget } from "./GroupEventsWidget";
import { AutomationsWidget } from "./AutomationsWidget";
import { MoversWidget } from "./MoversWidget";
import { FleetHistoryWidget } from "./FleetHistoryWidget";

export interface WidgetDef {
  title: string;
  // One line for the hidden-widgets tray.
  description: string;
  Component: ComponentType<WidgetProps>;
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  trackerRail: {
    title: "Trackers",
    description: "Quick links to every tracker, with their health",
    Component: TrackerRail,
  },
  summary: {
    title: "Summary",
    description: "Fleet upload, download, buffer and bonus totals",
    Component: SummaryCards,
  },
  attention: {
    title: "Needs attention",
    description: "Stale or failing sources, and how fresh your data is",
    Component: AttentionWidget,
  },
  targets: {
    title: "Targets",
    description: "Targets in progress, closest to done first",
    Component: TargetsWidget,
  },
  groupEvents: {
    title: "Group changes",
    description: "Recent promotions and demotions",
    Component: GroupEventsWidget,
  },
  automations: {
    title: "Automations fired",
    description: "The automations that ran most recently",
    Component: AutomationsWidget,
  },
  movers: {
    title: "Biggest movers",
    description: "Trackers whose upload, buffer, bonus or ratio changed most",
    Component: MoversWidget,
  },
  fleetHistory: {
    title: "Fleet history",
    description: "A sparkline of total buffer, upload or bonus over the range",
    Component: FleetHistoryWidget,
  },
};

// Grid classes per size and height. Full literal names so Tailwind can find
// them: phones stack everything, tablets use half or full width.
export const SIZE_CLASSES: Record<WidgetSize, string> = {
  s: "col-span-12 md:col-span-6 lg:col-span-4",
  m: "col-span-12 md:col-span-6",
  l: "col-span-12 lg:col-span-8",
  full: "col-span-12",
};

const ROW_CLASSES: Record<number, string> = {
  1: "md:row-span-1",
  2: "md:row-span-2",
  3: "md:row-span-3",
  4: "md:row-span-4",
  5: "md:row-span-5",
  6: "md:row-span-6",
};

export function rowClass(rows: number): string {
  return ROW_CLASSES[rows] ?? ROW_CLASSES[1];
}
