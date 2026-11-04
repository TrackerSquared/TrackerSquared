import { useState } from "react";
import type { Source, Tracker } from "../../types/tracker";
import { TrackersRowProwlarr } from "./TrackersRowProwlarr";
import { TrackersRowActions } from "./TrackersRowActions";
import { UserGroupBadge } from "../tracker/UserGroupBadge";

interface TrackersRowDrawerProps {
  tracker: Tracker;
  sources: Source[];
  onOpenLinkModal: () => void;
  onEditTracker: () => void;
  onEditCredentials: () => void;
  onToast: (toast: { type: "success" | "error"; title: string; message: string }) => void;
  onCollapse: () => void;
}

export function TrackersRowDrawer({
  tracker,
  sources,
  onOpenLinkModal,
  onEditTracker,
  onEditCredentials,
  onToast,
  onCollapse,
}: TrackersRowDrawerProps) {
  const [activeTab, setActiveTab] = useState<"prowlarr" | "actions">("prowlarr");

  return (
    <div className="p-4 sm:p-5 bg-slate-50/80 dark:bg-slate-950/70 border-t border-b border-slate-200/90 dark:border-slate-800 space-y-4">
      {/* Drawer Top Navigation / Tab Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-500" />
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-tight">
            Details & Integrations: <span className="text-blue-600 dark:text-blue-400">{tracker.name}</span>
          </h3>
          {tracker.last_group_event && (
            <UserGroupBadge
              groupName={tracker.last_group_event.to_group}
              timestamp={tracker.last_group_event.timestamp}
              size="xs"
            />
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Mobile Tab Switcher */}
          <div className="inline-flex lg:hidden items-center p-0.5 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setActiveTab("prowlarr")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                activeTab === "prowlarr"
                  ? "bg-slate-900 text-white dark:bg-slate-700"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              Prowlarr
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("actions")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                activeTab === "actions"
                  ? "bg-slate-900 text-white dark:bg-slate-700"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              Actions & Settings
            </button>
          </div>

          <button
            type="button"
            onClick={onCollapse}
            className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            ✕ Collapse
          </button>
        </div>
      </div>

      {/* Desktop 2-Column Grid (or Mobile Tabbed) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        {/* Left Side: Prowlarr Section (7 cols) */}
        <div
          className={`min-w-0 lg:col-span-7 ${
            activeTab === "prowlarr" ? "block" : "hidden lg:block"
          }`}
        >
          <TrackersRowProwlarr
            trackerId={tracker.id}
            trackerName={tracker.name}
            onOpenLinkModal={onOpenLinkModal}
            onToast={onToast}
          />
        </div>

        {/* Right Side: Actions & Configuration Section (5 cols) */}
        <div
          className={`min-w-0 lg:col-span-5 ${
            activeTab === "actions" ? "block" : "hidden lg:block"
          }`}
        >
          <TrackersRowActions
            tracker={tracker}
            sources={sources}
            onEditTracker={onEditTracker}
            onEditCredentials={onEditCredentials}
            onToast={onToast}
          />
        </div>
      </div>
    </div>
  );
}
