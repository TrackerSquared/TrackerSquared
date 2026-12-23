import { useNotification, type PopupItem } from "../../context/NotificationContext";
import { NotificationTypeIcon } from "./NotificationIcons";
import { NotificationActions } from "./NotificationActions";
import { notificationTone } from "./notificationTone";
import type { Action } from "../../types/automation";
import { IconButton } from "../ui/Button";
import { XIcon } from "../ui/icons";

// The stack of popups in the bottom-right corner: new notifications and toasts.
// Rendered inside the router, as notifications can link to pages.
export function NotificationPopupViewport() {
  const { activePopups, dismissPopup, executeAction, setIsRead } = useNotification();

  if (activePopups.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2.5 sm:w-96 pointer-events-none"
    >
      {activePopups.map((popup) => (
        <PopupCard
          key={popup.id}
          popup={popup}
          onDismiss={() => dismissPopup(popup.id)}
          onExecuteAction={(action) => executeAction(action, popup.notificationId)}
          onNavigate={() => {
            if (popup.notificationId) void setIsRead(popup.notificationId);
            dismissPopup(popup.id);
          }}
        />
      ))}
    </div>
  );
}

// One popup: the Card surface with a stripe and icon in the notification's
// colour, laid out like a row in the bell panel.
function PopupCard({
  popup,
  onDismiss,
  onExecuteAction,
  onNavigate,
}: {
  popup: PopupItem;
  onDismiss: () => void;
  onExecuteAction: (action: Action) => Promise<void>;
  onNavigate: () => void;
}) {
  const tone = notificationTone(popup.type);

  // Throws on failure, so the popup stays up to try again.
  const runAction = async (action: Action) => {
    await onExecuteAction(action);
    onDismiss();
  };

  return (
    <div
      role="alert"
      className="pointer-events-auto relative overflow-hidden flex items-start gap-3 pl-5 pr-3 py-3 bg-surface rounded-2xl border border-line shadow-xl animate-in fade-in slide-in-from-bottom-3 duration-200"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${tone.accent}`} aria-hidden />

      <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${tone.chip}`}>
        <NotificationTypeIcon type={popup.type} className="w-4 h-4" />
      </span>

      <div className="flex-1 min-w-0 pt-0.5">
        {popup.title && (
          <h3 className="text-xs font-bold text-fg leading-snug break-words">{popup.title}</h3>
        )}
        <p className={`text-xs text-fg-secondary leading-snug break-words ${popup.title ? "mt-0.5" : ""}`}>
          {popup.message}
        </p>
        {popup.actions && popup.actions.length > 0 && (
          <NotificationActions className="mt-2.5" actions={popup.actions} onExecute={runAction} onNavigate={onNavigate} />
        )}
      </div>

      <IconButton variant="ghost" size="sm" aria-label="Dismiss notification" icon={<XIcon />} onClick={onDismiss} className="-mt-0.5" />
    </div>
  );
}
