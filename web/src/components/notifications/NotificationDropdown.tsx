import { useState, useRef, useEffect } from "react";
import { useStoredState } from "../../hooks/useStoredState";
import { storageKey } from "../../utils/viewState";
import { useNotification } from "../../context/NotificationContext";
import { NotificationTypeIcon, EyeMarkReadIcon, TrashIcon } from "./NotificationIcons";
import type { Action } from "../../types/automation";
import type { NotificationItem } from "../../types/notification";

interface NotificationDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

type Filter = "all" | "unread";
const FILTER_KEY = storageKey("notifications", "filter");
const parseFilter = (v: unknown): Filter | undefined => (v === "all" || v === "unread" ? v : undefined);

export function NotificationDropdown({ isOpen, onClose, triggerRef }: NotificationDropdownProps) {
  const {
    notifications,
    unreadCount,
    setIsRead,
    deleteNotification,
    executeAction,
    markAllAsRead,
    isLoading,
  } = useNotification();
  const dropdownRef = useRef<HTMLDivElement>(null);
  // All or unread is remembered in this browser.
  const [filter, setFilter] = useStoredState(FILTER_KEY, "unread", parseFilter);

  // Close on click outside (ignoring clicks on the trigger button)
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        (!triggerRef?.current || !triggerRef.current.contains(target))
      ) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose, triggerRef]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && isOpen) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayedNotifications =
    filter === "unread" ? notifications.filter((n) => !n.is_read) : notifications;

  return (
    <div
      ref={dropdownRef}
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden flex flex-col animate-in fade-in slide-in-from-top-2 duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        <div className="flex items-center gap-2">
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">Notifications</h3>
          {unreadCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
              {unreadCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {/* Tabs / Filter bar */}
      <div className="flex items-center border-b border-slate-100 dark:border-slate-800 text-xs px-2 pt-1.5">
        <button
          type="button"
          onClick={() => setFilter("unread")}
          className={`px-3 py-1.5 font-semibold rounded-lg transition-colors cursor-pointer ${
            filter === "unread"
              ? "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          Unread ({unreadCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`px-3 py-1.5 font-semibold rounded-lg transition-colors cursor-pointer ${
            filter === "all"
              ? "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          All ({notifications.length})
        </button>
      </div>

      {/* Notification items list */}
      <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
        {isLoading && notifications.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading notifications...</div>
        ) : displayedNotifications.length === 0 ? (
          <div className="py-12 text-center px-4">
            <div className="w-10 h-10 mx-auto mb-2 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">All caught up!</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {filter === "unread" ? "No unread notifications" : "No notifications to show"}
            </p>
          </div>
        ) : (
          displayedNotifications.map((notif) => (
            <NotificationRow
              key={notif.id}
              notification={notif}
              currentFilter={filter}
              onToggleRead={(isRead) => setIsRead(notif.id, isRead)}
              onDelete={() => deleteNotification(notif.id)}
              onExecuteAction={(action) => executeAction(action, notif.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function NotificationRow({
  notification,
  currentFilter,
  onToggleRead,
  onDelete,
  onExecuteAction,
}: {
  notification: NotificationItem;
  currentFilter: "all" | "unread";
  onToggleRead: (isRead: boolean) => void;
  onDelete: () => void;
  onExecuteAction: (action: Action) => Promise<void>;
}) {
  const [isExecuting, setIsExecuting] = useState(false);

  const getIconColor = () => {
    switch (notification.type) {
      case "target_met":
        return "text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40";
      case "target_lost":
      case "alert":
        return "text-rose-500 bg-rose-50 dark:bg-rose-950/40";
      case "warning":
      case "join_date":
        return "text-amber-500 bg-amber-50 dark:bg-amber-950/40";
      case "info":
      default:
        return "text-blue-500 bg-blue-50 dark:bg-blue-950/40";
    }
  };

  const handleAction = async (e: React.MouseEvent, action: Action) => {
    e.stopPropagation();
    if (isExecuting) return;
    setIsExecuting(true);
    try {
      await onExecuteAction(action);
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!notification.is_read) {
          onToggleRead(true);
        }
      }}
      className={`p-3.5 flex items-start gap-3 transition-colors group ${
        notification.is_read
          ? "opacity-75 hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
          : "bg-blue-50/30 dark:bg-blue-950/20 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 cursor-pointer"
      }`}
      title={!notification.is_read ? "Click to mark as read" : undefined}
    >
      <div className={`p-2 rounded-xl shrink-0 ${getIconColor()}`}>
        <NotificationTypeIcon type={notification.type} className="w-4 h-4" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {notification.title}
          </h4>
          {!notification.is_read && (
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" title="Unread" />
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug break-words">
          {notification.message}
        </p>

        {notification.actions && notification.actions.length > 0 && !notification.is_read && (
          <div className="flex items-center gap-2 mt-2.5">
            {notification.actions.map((act, index) => {
              if (!act.action) return null;
              let btnStyle = "bg-blue-600 hover:bg-blue-500 text-white";
              if (act.style === "danger") {
                btnStyle = "bg-rose-600 hover:bg-rose-500 text-white";
              } else if (act.style === "secondary") {
                btnStyle = "bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200";
              }

              return (
                <button
                  key={index}
                  type="button"
                  disabled={isExecuting}
                  onClick={(e) => act.action && handleAction(e, act.action)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${btnStyle}`}
                >
                  {isExecuting ? "Executing..." : act.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {/* Toggle Read/Unread Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleRead(!notification.is_read);
          }}
          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md transition-colors cursor-pointer"
          title={
            notification.is_read
              ? "Mark as unread"
              : currentFilter === "all"
              ? "Mark as read"
              : "Dismiss"
          }
        >
          {notification.is_read ? (
            <EyeMarkReadIcon className="w-4 h-4 opacity-40 hover:opacity-100" />
          ) : currentFilter === "all" ? (
            <EyeMarkReadIcon className="w-4 h-4 text-blue-500 hover:text-blue-600" />
          ) : (
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
        </button>

        {/* Delete Notification Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 p-1 rounded-md transition-colors cursor-pointer"
          title="Delete notification"
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
