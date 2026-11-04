import { useState } from "react";
import { useNotification, type PopupItem } from "../../context/NotificationContext";
import { NotificationTypeIcon } from "./NotificationIcons";
import type { Action } from "../../types/automation";

export function NotificationPopupViewport() {
  const { activePopups, dismissPopup, executeAction } = useNotification();

  if (activePopups.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none p-2 sm:p-0"
    >
      {activePopups.map((popup) => (
        <PopupCard
          key={popup.id}
          popup={popup}
          onDismiss={() => dismissPopup(popup.id)}
          onExecuteAction={(action) => executeAction(action, popup.notificationId)}
        />
      ))}
    </div>
  );
}

function PopupCard({
  popup,
  onDismiss,
  onExecuteAction,
}: {
  popup: PopupItem;
  onDismiss: () => void;
  onExecuteAction: (action: Action) => Promise<void>;
}) {
  const [isExecuting, setIsExecuting] = useState(false);

  const getBorderAndBg = () => {
    switch (popup.type) {
      case "target_met":
        return "bg-slate-900/95 dark:bg-slate-900/95 text-slate-100 border-emerald-500/40 shadow-emerald-950/20";
      case "target_lost":
      case "alert":
        return "bg-slate-900/95 dark:bg-slate-900/95 text-slate-100 border-rose-500/40 shadow-rose-950/20";
      case "warning":
      case "join_date":
        return "bg-slate-900/95 dark:bg-slate-900/95 text-slate-100 border-amber-500/40 shadow-amber-950/20";
      case "info":
      default:
        return "bg-slate-900/95 dark:bg-slate-900/95 text-slate-100 border-blue-500/30 shadow-slate-950/30";
    }
  };

  const getIconColor = () => {
    switch (popup.type) {
      case "target_met":
        return "text-emerald-400";
      case "target_lost":
      case "alert":
        return "text-rose-400";
      case "warning":
      case "join_date":
        return "text-amber-400";
      case "info":
      default:
        return "text-blue-400";
    }
  };

  const handleActionClick = async (action: Action) => {
    if (isExecuting) return;
    setIsExecuting(true);
    try {
      await onExecuteAction(action);
      onDismiss();
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div
      role="alert"
      className={`pointer-events-auto flex flex-col p-4 rounded-xl border shadow-xl backdrop-blur-md text-xs font-medium transition-all duration-200 animate-in fade-in slide-in-from-bottom-3 ${getBorderAndBg()}`}
    >
      <div className="flex items-start gap-3">
        <span className={`shrink-0 mt-0.5 ${getIconColor()}`}>
          <NotificationTypeIcon type={popup.type} className="w-5 h-5" />
        </span>

        <div className="flex-1 min-w-0">
          {popup.title && (
            <h4 className="font-semibold text-slate-100 text-sm tracking-tight mb-1 leading-snug break-words">
              {popup.title}
            </h4>
          )}
          <p className="text-slate-300 leading-relaxed break-words">{popup.message}</p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 p-1 text-slate-400 hover:text-white rounded-md transition-colors cursor-pointer"
          aria-label="Dismiss notification"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {popup.actions && popup.actions.length > 0 && (
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-700/60 justify-end">
          {popup.actions.map((act, index) => {
            if (!act.action) return null;
            let btnStyle = "bg-blue-600 hover:bg-blue-500 text-white shadow-xs";
            if (act.style === "danger") {
              btnStyle = "bg-rose-600 hover:bg-rose-500 text-white shadow-xs";
            } else if (act.style === "secondary") {
              btnStyle = "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700";
            }

            return (
              <button
                key={index}
                type="button"
                disabled={isExecuting}
                onClick={() => act.action && handleActionClick(act.action)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${btnStyle}`}
              >
                {isExecuting ? "Executing..." : act.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
