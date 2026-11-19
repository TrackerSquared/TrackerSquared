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
  action?: Action;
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
