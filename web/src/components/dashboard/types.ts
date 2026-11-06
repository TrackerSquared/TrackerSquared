import type { QueryRange, TrackerWithStats } from "../../types/tracker";
import type { GridSize } from "./layout";

// What the dashboard hands every widget. Widgets that need more fetch it
// themselves, so a hidden widget costs nothing.
export interface WidgetProps {
  trackersWithStats: TrackerWithStats[];
  // True until trackersWithStats first loads; it's empty until then. Widgets
  // show their own placeholder (TileSkeleton) meanwhile, not "nothing here".
  loading: boolean;
  range: QueryRange;
  // The tile's size in grid units, for choosing how much to show.
  size: GridSize;
  // The widget's saved settings, as set by its OptionsEditor. Unchecked: each
  // widget parses its own.
  options?: Record<string, unknown>;
  // Saves new options, for choices made on the tile itself such as a metric
  // toggle. Kept with the layout, like the OptionsEditor's.
  onOptionsChange: (options: Record<string, unknown>) => void;
}

// What a widget's settings panel gets, opened from Customise in edit mode.
export interface WidgetOptionsEditorProps {
  options?: Record<string, unknown>;
  onChange: (options: Record<string, unknown>) => void;
  trackersWithStats: TrackerWithStats[];
}
