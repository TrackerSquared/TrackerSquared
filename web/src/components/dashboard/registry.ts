import type { ComponentType } from "react";
import { WIDGET_SPECS, type WidgetId } from "./layout";
import type { TrackerWithStats } from "../../types/tracker";
import { railFitRows } from "./railLayout";
import { showsStatCards } from "./widgetSize";
import type { WidgetOptionsEditorProps, WidgetProps } from "./types";
import { SummaryCards, SummaryOptionsEditor } from "./SummaryCards";
import { RailOptionsEditor, TrackerRail } from "./TrackerRail";
import { AttentionWidget } from "./AttentionWidget";
import { TargetsWidget } from "./TargetsWidget";
import { GroupEventsWidget } from "./GroupEventsWidget";
import { AutomationsWidget } from "./AutomationsWidget";
import { FreeleechWidget } from "./FreeleechWidget";
import { MoversWidget } from "./MoversWidget";
import { FleetHistoryWidget } from "./FleetHistoryWidget";

// To add a widget:
//   1. give it an id and size limits in WIDGET_SPECS (layout.ts);
//   2. write a component that takes WidgetProps and lays itself out from
//      props.size (grid units), usually inside a DashboardTile;
//   3. describe it here. Saved layouts pick it up at the bottom automatically.
//      If how tall it's worth being depends on the data (e.g. how many
//      trackers there are), give it fitRows; if its widest useful size
//      depends on its height, give it fitCols; if it has settings, give it an
//      OptionsEditor, and read them from props.options.
export interface WidgetDef {
  title: string;
  // One line for the hidden-widgets tray.
  description: string;
  Component: ComponentType<WidgetProps>;
  // The most rows worth having at a width, given the data: past this there'd
  // be empty space. Limits resizing below the spec's max.
  fitRows?: (w: number, data: { trackersWithStats: TrackerWithStats[] }) => number;
  // The most columns worth having at a height, below the spec's max, when
  // that depends on the height (e.g. wider only in the short form).
  fitCols?: (h: number) => number;
  // The widget's settings panel, opened from its Customise button in edit mode.
  OptionsEditor?: ComponentType<WidgetOptionsEditorProps>;
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  trackerRail: {
    title: "Trackers",
    description: "Quick links to every tracker, with their health",
    Component: TrackerRail,
    OptionsEditor: RailOptionsEditor,
    fitRows: (w, { trackersWithStats }) =>
      railFitRows(w, trackersWithStats.length, WIDGET_SPECS.trackerRail.min.h, WIDGET_SPECS.trackerRail.max.h),
  },
  summary: {
    title: "Summary",
    description: "Fleet upload, download, buffer and bonus totals",
    Component: SummaryCards,
    OptionsEditor: SummaryOptionsEditor,
  },
  attention: {
    title: "Sync status",
    description: "How fresh each tracker's data is, by source, with problems first",
    Component: AttentionWidget,
    // Six columns hold the bars; the short form's figures can use eight.
    fitCols: (h) => (showsStatCards({ w: 0, h }) ? 8 : 6),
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
    // Seven columns hold the list; the short form's figures can go wider.
    fitCols: (h) => (showsStatCards({ w: 0, h }) ? 12 : 7),
  },
  freeleech: {
    title: "Freeleech",
    description: "Running and upcoming freeleech, then recent events",
    Component: FreeleechWidget,
    // Five columns hold the list; the short form's figures can go wider.
    fitCols: (h) => (showsStatCards({ w: 0, h }) ? 12 : 5),
  },
  automations: {
    title: "Automations fired",
    description: "The automations that ran most recently",
    Component: AutomationsWidget,
    // Five columns hold the list; the short form's figures can go wider.
    fitCols: (h) => (showsStatCards({ w: 0, h }) ? 12 : 5),
  },
  movers: {
    title: "Biggest movers",
    description: "Trackers whose upload, buffer, bonus or ratio changed most",
    Component: MoversWidget,
    // Six columns hold the list; the short form's figures can go wider.
    fitCols: (h) => (showsStatCards({ w: 0, h }) ? 12 : 6),
  },
  fleetHistory: {
    title: "Fleet history",
    description: "A sparkline of total buffer, upload or bonus over the range",
    Component: FleetHistoryWidget,
  },
};
