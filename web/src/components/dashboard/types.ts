import type { QueryRange, TrackerWithStats } from "../../types/tracker";

// What the dashboard hands every widget. Widgets that need more fetch it
// themselves, so a hidden widget costs nothing.
export interface WidgetProps {
  trackersWithStats: TrackerWithStats[];
  range: QueryRange;
}
