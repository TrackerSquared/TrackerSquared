import { createContext, useContext } from "react";
import type { Action } from "../types/automation";
import type { NotificationItem, NotificationType, NotificationAction } from "../types/notification";

export type ToastType = "success" | "error" | "info" | "warning";

export interface PopupItem {
  id: string;
  notificationId?: number;
  type: NotificationType;
  title?: string;
  message: string;
  actions?: NotificationAction[];
  duration?: number;
}

export interface NotificationContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  isLoading: boolean;
  activePopups: PopupItem[];
  dismissNotification: (id: number) => Promise<void>;
  deleteNotification: (id: number) => Promise<void>;
  setIsRead: (id: number, isRead?: boolean) => Promise<void>;
  dismissPopup: (popupId: string) => void;
  executeAction: (action: Action, notificationId?: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  // Deletes every read notification.
  clearRead: () => Promise<void>;
  refetch: () => Promise<void>;
  
  // Toast compatibility API
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number) => void;
  info: (message: string, duration?: number) => void;
  warning: (message: string, duration?: number) => void;
  dismissToast: (id: string) => void;
}

export const NotificationContext = createContext<NotificationContextValue | null>(null);

export function useNotification(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotification must be used within a NotificationProvider");
  }
  return ctx;
}

/**
 * Re-export useToast pointing to the unified notification context
 * for seamless backward-compatibility.
 */
export function useToast() {
  const ctx = useNotification();
  return {
    showToast: ctx.showToast,
    success: ctx.success,
    error: ctx.error,
    info: ctx.info,
    warning: ctx.warning,
    dismissToast: ctx.dismissToast,
  };
}
