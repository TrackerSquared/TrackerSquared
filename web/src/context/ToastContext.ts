import { useNotification, type ToastType } from "./NotificationContext";

export type { ToastType };

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  duration: number;
}

export interface ToastContextValue {
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number) => void;
  info: (message: string, duration?: number) => void;
  warning: (message: string, duration?: number) => void;
  dismissToast: (id: string) => void;
}

/**
 * Hook to access the unified toast and notification system.
 * Transparently backward-compatible with all existing components.
 */
export function useToast(): ToastContextValue {
  const notif = useNotification();
  return {
    showToast: notif.showToast,
    success: notif.success,
    error: notif.error,
    info: notif.info,
    warning: notif.warning,
    dismissToast: notif.dismissToast,
  };
}
