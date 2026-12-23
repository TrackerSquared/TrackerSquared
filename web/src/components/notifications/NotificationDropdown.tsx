import { queries } from "../../api/queries";
import { useState, useRef, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useStoredState } from "../../hooks/useStoredState";
import { useQuery } from "@tanstack/react-query";
import { useNow } from "../../hooks/useNow";
import { useSettings } from "../../context/SettingsContext";
import { formatTimestamp, getTimestampTooltip, parseUtcBackendDateTime } from "../../utils/format";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { storageKey } from "../../utils/viewState";
import { useNotification } from "../../context/NotificationContext";
import { BellIcon, NotificationTypeIcon, EyeMarkReadIcon } from "./NotificationIcons";
import { NotificationActions } from "./NotificationActions";
import { notificationTone } from "./notificationTone";
import type { Action } from "../../types/automation";
import type { NotificationItem } from "../../types/notification";
import type { Tracker } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { AnimatedHeight } from "../common/AnimatedHeight";
import { RangePills } from "../common/RangePills";
import { Button, IconButton } from "../ui/Button";
import { CheckIcon, SpinnerIcon, TrashIcon, XIcon } from "../ui/icons";

interface NotificationDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

type Filter = "all" | "unread";
const FILTER_KEY = storageKey("notifications", "filter");
const parseFilter = (v: unknown): Filter | undefined => (v === "all" || v === "unread" ? v : undefined);

// The panel under the navbar bell. Its width is fixed; its height follows the
// list, easing between a floor (min-h-40) and a ceiling (max-h-[26rem]), past
// which the list scrolls.
export function NotificationDropdown({ isOpen, ...rest }: NotificationDropdownProps) {
  return isOpen ? <NotificationPanel {...rest} /> : null;
}

function NotificationPanel({ onClose, triggerRef }: Omit<NotificationDropdownProps, "isOpen">) {
  const {
    notifications,
    unreadCount,
    setIsRead,
    deleteNotification,
    executeAction,
    markAllAsRead,
    clearRead,
    isLoading,
  } = useNotification();
  const dropdownRef = useRef<HTMLDivElement>(null);
  // All or unread is remembered in this browser.
  const [filter, setFilter] = useStoredState(FILTER_KEY, "unread", parseFilter);
  const [bulkBusy, setBulkBusy] = useState<"read" | "clear" | null>(null);
  // Same cache as the rest of the app, so it's usually loaded already.
  const { data: trackers } = useQuery(queries.trackers.list());
  const trackersBySlug = useMemo(() => new Map((trackers ?? []).map((t) => [t.slug, t])), [trackers]);
  // Keeps the "5m ago" times right while the panel is open.
  useNow(60_000);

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
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose, triggerRef]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const readCount = notifications.length - unreadCount;
  const displayedNotifications =
    filter === "unread" ? notifications.filter((n) => !n.is_read) : notifications;

  const runBulk = async (kind: "read" | "clear") => {
    setBulkBusy(kind);
    try {
      await (kind === "read" ? markAllAsRead() : clearRead());
    } finally {
      setBulkBusy(null);
    }
  };

  return (
    <div
      ref={dropdownRef}
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-1rem)] rounded-2xl bg-surface border border-line shadow-xl z-50 overflow-hidden flex flex-col animate-in fade-in slide-in-from-top-2 duration-150"
    >
      {/* Header, laid out like a dashboard tile's */}
      <header className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-line-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <BellIcon className="w-4 h-4 shrink-0 text-accent-fg" />
          <h2 className="text-sm font-bold text-fg tracking-tight truncate">Notifications</h2>
        </div>
        <RangePills<Filter>
          presets={[
            { value: "unread", label: `Unread (${unreadCount})`, title: "Show unread notifications" },
            { value: "all", label: `All (${notifications.length})`, title: "Show every notification" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </header>

      {/* List: scrolls past the ceiling, eases its height as rows come and go */}
      <div className="max-h-[26rem] overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--line-emphasis)_transparent]">
        <AnimatedHeight>
          <div className="min-h-40 flex flex-col">
            {isLoading && notifications.length === 0 ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-xs text-fg-muted">
                <SpinnerIcon className="w-3.5 h-3.5" />
                Loading notifications…
              </div>
            ) : displayedNotifications.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 px-4 text-center">
                <span className="w-9 h-9 rounded-xl bg-muted text-fg-subtle flex items-center justify-center">
                  <CheckIcon className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-fg-secondary">All caught up</p>
                  <p className="text-xs text-fg-muted mt-0.5">
                    {filter === "unread" ? "No unread notifications" : "No notifications to show"}
                  </p>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-line-subtle">
                {displayedNotifications.map((notif) => (
                  <NotificationRow
                    key={notif.id}
                    notification={notif}
                    currentFilter={filter}
                    tracker={notif.tracker_slug != null ? trackersBySlug.get(notif.tracker_slug) : undefined}
                    onNavigate={onClose}
                    onToggleRead={(isRead) => setIsRead(notif.id, isRead)}
                    onDelete={() => deleteNotification(notif.id)}
                    onExecuteAction={(action) => executeAction(action, notif.id)}
                  />
                ))}
              </ul>
            )}
          </div>
        </AnimatedHeight>
      </div>

      {/* Footer: always shown so the panel doesn't shift */}
      <footer className="flex items-center justify-between gap-2 px-2 py-1.5 border-t border-line-subtle">
        <Button
          variant="ghost"
          size="sm"
          icon={<CheckIcon />}
          busy={bulkBusy === "read"}
          disabled={unreadCount === 0 || bulkBusy === "clear"}
          onClick={() => runBulk("read")}
        >
          Mark all read
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<TrashIcon />}
          busy={bulkBusy === "clear"}
          disabled={readCount === 0 || bulkBusy === "read"}
          onClick={() => runBulk("clear")}
          title="Delete every read notification"
        >
          Clear read
        </Button>
      </footer>
    </div>
  );
}

function NotificationRow({
  notification,
  currentFilter,
  tracker,
  onNavigate,
  onToggleRead,
  onDelete,
  onExecuteAction,
}: {
  notification: NotificationItem;
  currentFilter: Filter;
  // The tracker it's about, when it has one and it still exists.
  tracker?: Tracker;
  onNavigate: () => void;
  onToggleRead: (isRead: boolean) => void;
  onDelete: () => void;
  onExecuteAction: (action: Action) => Promise<void>;
}) {
  const { is_read: isRead } = notification;
  const { settings } = useSettings();
  const createdAt = parseUtcBackendDateTime(notification.created_at);
  const tone = notificationTone(notification.type);
  const hasActions = !isRead && notification.actions && notification.actions.length > 0;

  // In the unread list, marking read takes the row away, so it reads as dismiss.
  const toggleLabel = isRead ? "Mark as unread" : currentFilter === "all" ? "Mark as read" : "Dismiss";

  return (
    <li
      onClick={() => {
        if (!isRead) onToggleRead(true);
      }}
      title={!isRead ? "Click to mark as read" : undefined}
      className={`group flex items-start gap-3 px-4 py-3 transition-colors ${
        isRead
          ? "hover:bg-muted"
          : "bg-accent-soft/40 hover:bg-accent-soft/70 cursor-pointer"
      }`}
    >
      <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${tone.chip} ${isRead ? "opacity-60" : ""}`}>
        <NotificationTypeIcon type={notification.type} className="w-4 h-4" />
      </span>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          {!isRead && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" aria-label="Unread" />}
          <h3
            className={`text-xs font-bold truncate ${
              isRead ? "text-fg-muted" : "text-fg"
            }`}
          >
            {notification.title}
          </h3>
        </div>
        <p
          className={`mt-0.5 text-xs leading-snug break-words ${
            isRead ? "text-fg-muted" : "text-fg-secondary"
          }`}
        >
          {notification.message}
        </p>

        <div className="mt-1.5 flex items-center gap-1.5 min-w-0 text-2xs text-fg-subtle">
          {tracker && (
            <>
              <Link
                to={trackerPath(tracker)}
                onClick={onNavigate}
                className="inline-flex items-center gap-1.5 min-w-0 font-semibold text-fg-muted hover:text-accent-fg"
              >
                <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="2xs" />
                <span className="truncate">{trackerLabel(tracker)}</span>
              </Link>
              <span aria-hidden>·</span>
            </>
          )}
          <time
            dateTime={isNaN(createdAt.getTime()) ? undefined : createdAt.toISOString()}
            title={getTimestampTooltip(createdAt, settings.timeFormat)}
            className="whitespace-nowrap"
          >
            {formatTimestamp(createdAt, settings.timeFormat)}
          </time>
        </div>

        {hasActions && (
          <NotificationActions
            className="mt-2.5"
            actions={notification.actions!}
            onExecute={onExecuteAction}
            onNavigate={() => {
              onToggleRead(true);
              onNavigate();
            }}
          />
        )}
      </div>

      <div className="flex items-center shrink-0 -mr-1.5 -mt-1">
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={toggleLabel}
          icon={!isRead && currentFilter === "unread" ? <XIcon /> : <EyeMarkReadIcon />}
          onClick={(e) => {
            e.stopPropagation();
            onToggleRead(!isRead);
          }}
        />
        <IconButton
          variant="danger-ghost"
          size="sm"
          aria-label="Delete notification"
          icon={<TrashIcon />}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        />
      </div>
    </li>
  );
}
