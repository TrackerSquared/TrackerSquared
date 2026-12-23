import type { Action } from "./automation";

export type NotificationType =
  | "join_date"
  | "target_met"
  | "target_lost"
  | "info"
  | "warning"
  | "alert";

export type NotificationStyle = "primary" | "secondary" | "danger";

export interface NotificationAction {
  label: string;
  style: NotificationStyle;
  // What the button does: runs an action on the server, or opens a page of the
  // app, such as /trackers/abc?event=1.
  action?: Action;
  link?: string;
}

export interface NotificationItem {
  id: number;
  tracker_slug?: string;
  type: NotificationType;
  title: string;
  message: string;
  actions?: NotificationAction[];
  is_read: boolean;
  created_at: string;
}
