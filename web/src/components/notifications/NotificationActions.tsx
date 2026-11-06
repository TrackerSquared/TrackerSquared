import { useState } from "react";
import { Button } from "../ui/Button";
import type { ButtonVariant } from "../ui/buttonStyles";
import type { Action } from "../../types/automation";
import type { NotificationAction, NotificationStyle } from "../../types/notification";

const VARIANT: Record<NotificationStyle, ButtonVariant> = {
  primary: "primary",
  secondary: "secondary",
  danger: "danger",
};

// The buttons a notification offers, e.g. "Run automation". The clicked one
// shows as busy and the rest are disabled until it finishes.
export function NotificationActions({
  actions,
  onExecute,
  className = "",
}: {
  actions: NotificationAction[];
  onExecute: (action: Action) => Promise<void>;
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
