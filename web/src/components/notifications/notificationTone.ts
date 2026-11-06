import type { NotificationType } from "../../types/notification";

// The colours for each kind of notification, shared by the bell panel and the
// popups. chip: the tinted square behind the icon. accent: the edge stripe on a
// popup. Full literal class names so Tailwind can find them.
export interface NotificationTone {
  chip: string;
  accent: string;
}

const SUCCESS: NotificationTone = {
  chip: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400",
  accent: "bg-emerald-500",
};
const DANGER: NotificationTone = {
  chip: "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400",
  accent: "bg-rose-500",
};
const WARNING: NotificationTone = {
  chip: "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400",
  accent: "bg-amber-500",
};
const INFO: NotificationTone = {
  chip: "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400",
  accent: "bg-blue-500",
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
