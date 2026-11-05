import type { QueryRange, TrackerWithStats } from "../../types/tracker";
import type { GridSize } from "./layout";

// What the dashboard hands every widget. Widgets that need more fetch it
// themselves, so a hidden widget costs nothing.
export interface WidgetProps {
  trackersWithStats: TrackerWithStats[];
  range: QueryRange;
  // The tile's size in grid units, for choosing how much to show.
  size: GridSize;
}
