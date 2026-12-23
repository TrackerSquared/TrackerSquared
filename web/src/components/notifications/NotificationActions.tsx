import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../ui/Button";
import { buttonClass, type ButtonVariant } from "../ui/buttonStyles";
import type { Action } from "../../types/automation";
import type { NotificationAction, NotificationStyle } from "../../types/notification";

const VARIANT: Record<NotificationStyle, ButtonVariant> = {
  primary: "primary",
  secondary: "secondary",
  danger: "danger",
};

// Only paths within the app: "//host" and "/\host" would leave it.
const isAppPath = (link: string) => /^\/(?![/\\])/.test(link);

// The buttons a notification offers, e.g. "Run automation". The clicked one
// shows as busy and the rest are disabled until it finishes. One with a link
// opens that page instead.
export function NotificationActions({
  actions,
  onExecute,
  onNavigate,
  className = "",
}: {
  actions: NotificationAction[];
  onExecute: (action: Action) => Promise<void>;
  // Called when a link is followed.
  onNavigate: () => void;
  className?: string;
}) {
  const [busyIndex, setBusyIndex] = useState<number | null>(null);

  const run = async (index: number, action: Action) => {
    setBusyIndex(index);
    try {
      await onExecute(action);
    } catch {
      // The provider already shows a failure popup.
    } finally {
      setBusyIndex(null);
    }
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {actions.map((act, index) => {
        if (act.link && isAppPath(act.link)) {
          return (
            <Link
              key={index}
              to={act.link}
              className={buttonClass(VARIANT[act.style] ?? "primary", "sm")}
              onClick={(e) => {
                e.stopPropagation();
                onNavigate();
              }}
            >
              {act.label}
            </Link>
          );
        }
        const action = act.action;
        if (!action) return null;
        return (
          <Button
            key={index}
            size="sm"
            variant={VARIANT[act.style] ?? "primary"}
            busy={busyIndex === index}
            disabled={busyIndex !== null && busyIndex !== index}
            onClick={(e) => {
              e.stopPropagation();
              void run(index, action);
            }}
          >
            {act.label}
          </Button>
        );
      })}
    </div>
  );
}
