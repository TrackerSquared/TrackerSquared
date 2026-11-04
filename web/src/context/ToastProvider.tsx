import { type ReactNode } from "react";
import { NotificationProvider } from "./NotificationProvider";

/**
 * ToastProvider now wraps NotificationProvider for backward compatibility.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  return <NotificationProvider>{children}</NotificationProvider>;
}
