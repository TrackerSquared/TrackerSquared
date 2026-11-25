import type { NotificationItem } from "./notification";

/**
 * One message on GET /api/events. The server sends each as a `data:` line of
 * JSON, told apart by `type`.
 */
export type ServerEvent =
    /** Data points changed for these trackers: their cached data is out of date. */
    | { type: "data"; trackers?: string[] }
    /** A notification was raised. */
    | { type: "notification"; notification: NotificationItem };

export type ServerEventType = ServerEvent["type"];

export const SERVER_EVENT_TYPES: readonly ServerEventType[] = ["data", "notification"];
