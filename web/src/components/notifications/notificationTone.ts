import type { NotificationType } from "../../types/notification";

// The colours for each kind of notification, shared by the bell panel and the
// popups. chip: the tinted square behind the icon. accent: the edge stripe on a
// popup. Full literal class names so Tailwind can find them.
export interface NotificationTone {
  chip: string;
  accent: string;
}

const SUCCESS: NotificationTone = {
  chip: "bg-success-soft text-success-fg",
  accent: "bg-success",
};
const DANGER: NotificationTone = {
  chip: "bg-danger-soft text-danger-fg",
  accent: "bg-danger",
};
const WARNING: NotificationTone = {
  chip: "bg-warning-soft text-warning-fg",
  accent: "bg-warning",
};
const INFO: NotificationTone = {
  chip: "bg-accent-soft text-accent-fg",
  accent: "bg-accent",
};

const TONES: Record<NotificationType, NotificationTone> = {
  target_met: SUCCESS,
  target_lost: DANGER,
  alert: DANGER,
  warning: WARNING,
  join_date: WARNING,
  info: INFO,
};

export function notificationTone(type: NotificationType): NotificationTone {
  return TONES[type] ?? INFO;
}
