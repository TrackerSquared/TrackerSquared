import { useState, useCallback, useRef, useEffect, useMemo, type ReactNode } from "react";
import {
  NotificationContext,
  type PopupItem,
  type ToastType,
} from "./NotificationContext";
import {
  fetchNotifications,
  setNotificationIsRead,
  deleteNotification as apiDeleteNotification,
  executeNotificationAction,
} from "../api/notifications";
import type { Action } from "../types/automation";
import type { NotificationItem, NotificationType } from "../types/notification";
import { NotificationPopupViewport } from "../components/notifications/NotificationPopupViewport";

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activePopups, setActivePopups] = useState<PopupItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const popupTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Count unread notifications
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  // Dismiss a popup from the screen
  const dismissPopup = useCallback((popupId: string) => {
    const timer = popupTimersRef.current.get(popupId);
    if (timer) {
      clearTimeout(timer);
      popupTimersRef.current.delete(popupId);
    }
    setActivePopups((prev) => prev.filter((p) => p.id !== popupId));
  }, []);

  // Enqueue a popup with optional auto-dismiss timer
  const enqueuePopup = useCallback(
    (popup: PopupItem) => {
      setActivePopups((prev) => [...prev.slice(-4), popup]);

      if (popup.duration && popup.duration > 0) {
        const timer = setTimeout(() => {
          dismissPopup(popup.id);
        }, popup.duration);
        popupTimersRef.current.set(popup.id, timer);
      }
    },
    [dismissPopup]
  );

  // Fetch all notifications from the backend
  const loadNotifications = useCallback(async () => {
    try {
      const data = await fetchNotifications();
      setNotifications(data);
    } catch (err) {
      console.warn("Failed to load notifications:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Set read status of a notification
  const setIsRead = useCallback(
    async (id: number, isRead = true) => {
      try {
        await setNotificationIsRead(id, isRead);
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, is_read: isRead } : n))
        );
        if (isRead) {
          setActivePopups((prev) => prev.filter((p) => p.notificationId !== id));
        }
      } catch (err) {
        console.error("Failed to update notification read status:", err);
      }
    },
    []
  );

  // Dismiss a notification on the backend and in state (marks as read)
  const dismissNotification = useCallback(
    async (id: number) => {
      await setIsRead(id, true);
    },
    [setIsRead]
  );

  // Delete a notification permanently
  const deleteNotification = useCallback(
    async (id: number) => {
      try {
        await apiDeleteNotification(id);
        setNotifications((prev) => prev.filter((n) => n.id !== id));
        setActivePopups((prev) => prev.filter((p) => p.notificationId !== id));
      } catch (err) {
        console.error("Failed to delete notification:", err);
      }
    },
    []
  );

  // Execute an action from a notification
  const executeAction = useCallback(
    async (action: Action, notificationId?: number) => {
      try {
        await executeNotificationAction(action, notificationId);
        if (notificationId) {
          setNotifications((prev) =>
            prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
          );
          setActivePopups((prev) => prev.filter((p) => p.notificationId !== notificationId));
        }
        enqueuePopup({
          id: `toast-${Date.now()}`,
          type: "target_met",
          title: "Success",
          message: "Action executed successfully.",
          duration: 3500,
        });
      } catch (err) {
        console.error("Failed to execute notification action:", err);
        enqueuePopup({
          id: `toast-err-${Date.now()}`,
          type: "alert",
          title: "Action Failed",
          message: "Could not execute action. Please check your settings or try again.",
          duration: 5000,
        });
        throw err;
      }
    },
    [enqueuePopup]
  );

  // Mark all unread notifications as read. There's no bulk endpoint, so it's
  // one request each; only the ones that succeeded change here.
  const markAllAsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.is_read);
    const results = await Promise.allSettled(unread.map((n) => setNotificationIsRead(n.id, true)));
    const done = new Set(unread.filter((_, i) => results[i].status === "fulfilled").map((n) => n.id));
    if (done.size < unread.length) {
      console.error(`Failed to mark ${unread.length - done.size} notification(s) as read`);
    }
    setNotifications((prev) => prev.map((n) => (done.has(n.id) ? { ...n, is_read: true } : n)));
    setActivePopups((prev) => prev.filter((p) => !p.notificationId || !done.has(p.notificationId)));
  }, [notifications]);

  // Delete every read notification, one request each like markAllAsRead.
  const clearRead = useCallback(async () => {
    const read = notifications.filter((n) => n.is_read);
    const results = await Promise.allSettled(read.map((n) => apiDeleteNotification(n.id)));
    const done = new Set(read.filter((_, i) => results[i].status === "fulfilled").map((n) => n.id));
    if (done.size < read.length) {
      console.error(`Failed to delete ${read.length - done.size} notification(s)`);
    }
    setNotifications((prev) => prev.filter((n) => !done.has(n.id)));
  }, [notifications]);

  // Backward-compatible Toast helpers
  const showToast = useCallback(
    (message: string, type: ToastType = "info", duration = 3500) => {
      let notifType: NotificationType = "info";
      let title: string | undefined;

      if (type === "success") {
        notifType = "target_met";
        title = "Success";
      } else if (type === "error") {
        notifType = "alert";
        title = "Error";
      } else if (type === "warning") {
        notifType = "warning";
        title = "Warning";
      }

      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      enqueuePopup({
        id,
        type: notifType,
        title,
        message,
        duration,
      });
    },
    [enqueuePopup]
  );

  const success = useCallback(
    (message: string, duration?: number) => showToast(message, "success", duration),
    [showToast]
  );
  const error = useCallback(
    (message: string, duration?: number) => showToast(message, "error", duration),
    [showToast]
  );
  const info = useCallback(
    (message: string, duration?: number) => showToast(message, "info", duration),
    [showToast]
  );
  const warning = useCallback(
    (message: string, duration?: number) => showToast(message, "warning", duration),
    [showToast]
  );
  const dismissToast = useCallback(
    (id: string) => dismissPopup(id),
    [dismissPopup]
  );

  // Initial load & real-time SSE stream with polling fallback
  useEffect(() => {
    let ignore = false;

    fetchNotifications()
      .then((data) => {
        if (!ignore) {
          setNotifications(data);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn("Failed to load notifications:", err);
        if (!ignore) {
          setIsLoading(false);
        }
      });

    let eventSource: EventSource | null = null;
    let fallbackInterval: number | null = null;

    try {
      eventSource = new EventSource("/api/notifications/stream");

      eventSource.onmessage = (event) => {
        try {
          const item: NotificationItem = JSON.parse(event.data);
          setNotifications((prev) => [item, ...prev.filter((n) => n.id !== item.id)]);

          // Show in bottom-left popup viewport
          // Sticky if actionable; auto-dismiss after 6s otherwise
          const isSticky = Boolean(item.actions && item.actions.length > 0);
          enqueuePopup({
            id: `popup-${item.id}-${Date.now()}`,
            notificationId: item.id,
            type: item.type,
            title: item.title,
            message: item.message,
            actions: item.actions,
            duration: isSticky ? 0 : 6000,
          });
        } catch (err) {
          console.error("Failed to parse SSE notification payload:", err);
        }
      };

      eventSource.onerror = (e) => {
        // Do not close eventSource; allow the browser to auto-reconnect using retry backoff
        console.warn("Notification SSE stream error, reconnecting:", e);
      };
    } catch (e) {
      console.warn("EventSource not supported, starting polling:", e);
      fallbackInterval = window.setInterval(loadNotifications, 30000);
    }

    const popupTimers = popupTimersRef.current;
    return () => {
      ignore = true;
      if (eventSource) {
        eventSource.close();
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
      popupTimers.forEach((timer) => clearTimeout(timer));
      popupTimers.clear();
    };
  }, [loadNotifications, enqueuePopup]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isLoading,
        activePopups,
        dismissNotification,
        deleteNotification,
        setIsRead,
        dismissPopup,
        executeAction,
        markAllAsRead,
        clearRead,
        refetch: loadNotifications,
        showToast,
        success,
        error,
        info,
        warning,
        dismissToast,
      }}
    >
      {children}
      <NotificationPopupViewport />
    </NotificationContext.Provider>
  );
}
