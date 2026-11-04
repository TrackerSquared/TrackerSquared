import apiClient from "./client";
import type { Action } from "../types/automation";
import type { NotificationItem } from "../types/notification";

/**
 * Fetch notifications from the backend API.
 */
export async function fetchNotifications(unreadOnly = false): Promise<NotificationItem[]> {
  const params = unreadOnly ? { unread_only: "true" } : {};
  const response = await apiClient.get<NotificationItem[]>("/notifications", { params });
  return response.data || [];
}

/**
 * Set a notification's read state via PUT /api/notifications/{id}/read
 */
export async function setNotificationIsRead(id: number, isRead = true): Promise<void> {
  await apiClient.put(`/notifications/${id}/read`, { is_read: isRead });
}

/**
 * Delete a notification via DELETE /api/notifications/{id}
 */
export async function deleteNotification(id: number): Promise<void> {
  await apiClient.delete(`/notifications/${id}`);
}

/**
 * Backward-compatible alias for marking as read.
 */
export const dismissNotification = (id: number) => setNotificationIsRead(id, true);

/**
 * Execute an action payload associated with a notification,
 * and optionally dismiss the notification upon success.
 */
export async function executeNotificationAction(action: Action, notificationId?: number): Promise<void> {
  await apiClient.post("/actions/execute", action);
  if (notificationId) {
    try {
      await setNotificationIsRead(notificationId, true);
    } catch (e) {
      console.warn("Failed to mark notification as read after executing action:", e);
    }
  }
}
