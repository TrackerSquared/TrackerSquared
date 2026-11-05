import type { ComponentType } from "react";
import type { WidgetId } from "./layout";
import type { WidgetProps } from "./types";
import { SummaryCards } from "./SummaryCards";
import { TrackerRail } from "./TrackerRail";
import { AttentionWidget } from "./AttentionWidget";
import { TargetsWidget } from "./TargetsWidget";
import { GroupEventsWidget } from "./GroupEventsWidget";
import { AutomationsWidget } from "./AutomationsWidget";
import { MoversWidget } from "./MoversWidget";
import { FleetHistoryWidget } from "./FleetHistoryWidget";

// To add a widget:
//   1. give it an id and size limits in WIDGET_SPECS (layout.ts);
//   2. write a component that takes WidgetProps and lays itself out from
//      props.size (grid units), usually inside a DashboardTile;
//   3. describe it here. Saved layouts pick it up at the bottom automatically.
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
