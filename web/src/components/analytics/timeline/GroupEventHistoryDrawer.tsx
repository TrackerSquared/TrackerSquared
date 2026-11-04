import { useState, useMemo, useEffect, useRef, type FC } from "react";
import type { GroupEvent, GroupEventType, Tracker } from "../../../types/tracker";
import { updateGroupEvent, deleteGroupEvent, type UpdateGroupEventInput } from "../../../api/progression";
import { getTrackerColor } from "../../../utils/theme";
import { Drawer } from "../../common/Drawer";
import { TrackerSelect } from "../../common/TrackerSelect";
import { CustomSelect } from "../../common/CustomSelect";

const CLOCK_ICON = (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
  </svg>
);
import { getEventBadgeInfo } from "./timelineVariants";
import { GroupEventEditForm } from "./GroupEventEditForm";
import { trackerLabel } from "../../../utils/trackers";

interface GroupEventHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  events: GroupEvent[];
  trackers: Tracker[];
  onEventUpdated: () => Promise<void> | void;
}

export const GroupEventHistoryDrawer: FC<GroupEventHistoryDrawerProps> = ({
  isOpen,
  onClose,
  events,
  trackers,
  onEventUpdated,
}) => {
  const [selectedTrackerId, setSelectedTrackerId] = useState<number | "all">("all");
  const [selectedType, setSelectedType] = useState<GroupEventType | "all">("all");
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cancels a pending delete confirmation on unmount.
  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    };
  }, []);

  // Lookup tracker map by id
  const trackerMap = useMemo(() => {
    const map = new Map<number, { tracker: Tracker; index: number }>();
    trackers.forEach((tracker, index) => {
      map.set(tracker.id, { tracker, index });
    });
    return map;
  }, [trackers]);

  // Filtered & sorted events list (newest first)
  const filteredEvents = useMemo(() => {
    let list = [...events];

    if (selectedTrackerId !== "all") {
      list = list.filter((ev) => ev.tracker_id === selectedTrackerId);
    }

    if (selectedType !== "all") {
      list = list.filter((ev) => ev.event_type === selectedType);
    }

    return list.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [events, selectedTrackerId, selectedType]);

  // Save handler for inline edit form
  const handleSaveEdit = async (updated: UpdateGroupEventInput) => {
    if (editingEventId === null) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await updateGroupEvent(editingEventId, updated);
      await onEventUpdated();
      setEditingEventId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update group event";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  // In-button delete handler (first click asks Confirm?, second click deletes)
  const handleDeleteClick = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = setTimeout(() => {
        setConfirmDeleteId(null);
      }, 3500);
      return;
    }

    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    setConfirmDeleteId(null);
    setDeletingId(id);
    setErrorMsg(null);

    try {
      await deleteGroupEvent(id);
      await onEventUpdated();
      if (editingEventId === id) setEditingEventId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete group event";
      setErrorMsg(msg);
    } finally {
      setDeletingId(null);
    }
  };


  const typeOptions: Array<{ id: GroupEventType | "all"; label: string }> = [
    { id: "all", label: "All Types" },
    { id: "promotion", label: "Promotions" },
    { id: "demotion", label: "Demotions" },
    { id: "initial", label: "Initial Placements" },
  ];


  const isFiltered = selectedTrackerId !== "all" || selectedType !== "all";

  return (
    <Drawer
      isOpen={isOpen}
      // While an event is being edited, closing cancels the edit first.
      onClose={editingEventId ? () => setEditingEventId(null) : onClose}
      width="lg"
      title={
        <span className="flex items-center gap-2">
          <span>Group Event History</span>
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200/50 dark:border-blue-800/40">
            {events.length}
          </span>
        </span>
      }
      description="Manage career milestones, promotions, and rank placements"
      icon={CLOCK_ICON}
    >
      {/* Error banner */}
      {errorMsg && (
        <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Controls Bar with Custom Dropdowns */}
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <TrackerSelect
            value={selectedTrackerId}
            onChange={(v) => setSelectedTrackerId(v === "all" ? "all" : Number(v))}
            items={trackers.map((t) => {
              const count = events.filter((e) => e.tracker_id === t.id).length;
              return {
                value: t.id,
                name: t.name,
                abbr: trackerLabel(t),
                meta: count,
              };
            })}
            allOption={{ value: "all", label: `All Trackers (${events.length})` }}
            heading="Filter by tracker"
            highlighted={selectedTrackerId !== "all"}
            className="min-w-44"
          />

          <CustomSelect<GroupEventType | "all">
            value={selectedType}
            onChange={setSelectedType}
            heading="Filter by type"
            options={typeOptions.map((opt) => ({
              value: opt.id,
              label: opt.label,
              meta: opt.id === "all" ? events.length : events.filter((e) => e.event_type === opt.id).length,
            }))}
            highlighted={selectedType !== "all"}
          />
        </div>

        {/* Reset Filters */}
        {isFiltered && (
          <button
            type="button"
            onClick={() => {
              setSelectedTrackerId("all");
              setSelectedType("all");
            }}
            className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition-colors"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Event Cards List */}
      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {filteredEvents.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
              No group events found
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {isFiltered
                ? "Try clearing your filters to see more events."
                : "Group progression events will appear here once recorded."}
            </p>
          </div>
        ) : (
          filteredEvents.map((ev) => {
            const trackerInfo = trackerMap.get(ev.tracker_id);
            const trackerName = trackerInfo?.tracker.name || `Tracker #${ev.tracker_id}`;
            const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
            const color = trackerInfo ? getTrackerColor(trackerInfo.index) : "#64748b";
            const badge = getEventBadgeInfo(ev.event_type);
            const isEditing = editingEventId === ev.id;
            const eventDate = new Date(ev.timestamp);

            return (
              <div
                key={ev.id}
                className={`rounded-2xl p-3.5 bg-white dark:bg-slate-900 border transition-all ${
                  isEditing
                    ? "border-blue-500 shadow-md ring-1 ring-blue-500/30"
                    : "border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                {/* Event Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {trackerName} ({trackerAbbr})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${badge.bgClass}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {/* Edit Button */}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEventId(isEditing ? null : ev.id)
                      }
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                        isEditing
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"
                          : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                      title="Edit Event"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                      </svg>
                    </button>

                    {/* In-Button Confirm Delete */}
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(ev.id)}
                      disabled={deletingId === ev.id}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors shrink-0 ${
                        confirmDeleteId === ev.id
                          ? "bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
                          : "text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      }`}
                      title={
                        confirmDeleteId === ev.id
                          ? "Click tick to confirm deletion"
                          : "Delete Event"
                      }
                    >
                      {confirmDeleteId === ev.id ? (
                        <svg className="w-4 h-4 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {/* Rank Transition Details */}
                <div className="mt-2 flex items-center justify-between text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    {ev.from_group ? (
                      <>
                        <span className="text-slate-500 dark:text-slate-400">
                          {ev.from_group}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="text-blue-600 dark:text-blue-400 font-bold">
                          {ev.to_group}
                        </span>
                      </>
                    ) : (
                      <span>
                        Placed in <span className="text-indigo-600 dark:text-indigo-400 font-bold">{ev.to_group}</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                    {eventDate.toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {/* Inline Edit Form */}
                {isEditing && (
                  <GroupEventEditForm
                    event={ev}
                    tracker={trackerInfo?.tracker}
                    onSave={handleSaveEdit}
                    onCancel={() => setEditingEventId(null)}
                    isSaving={isSaving}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </Drawer>
  );
};
