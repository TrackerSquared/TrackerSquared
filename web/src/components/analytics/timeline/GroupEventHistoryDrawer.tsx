import { useState, useMemo, type FC } from "react";
import type { GroupEvent, GroupEventType, Tracker } from "../../../types/tracker";
import { updateGroupEvent, deleteGroupEvent, type UpdateGroupEventInput } from "../../../api/progression";
import { trackerColors } from "../../../utils/theme";
import { Drawer } from "../../common/Drawer";
import { TrackerSelect } from "../../common/TrackerSelect";
import { CustomSelect } from "../../common/CustomSelect";
import { getEventBadgeInfo } from "./timelineVariants";
import { GroupEventEditForm } from "./GroupEventEditForm";
import { trackerLabel } from "../../../utils/trackers";
import { Button, IconButton } from "../../ui/Button";
import { ConfirmIconButton } from "../../common/ConfirmIconButton";
import { ClockIcon, PencilIcon, TrashIcon } from "../../ui/icons";
import { Alert } from "../../ui/Alert";

interface GroupEventHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  events: GroupEvent[];
  trackers: Tracker[];
  onEventUpdated: () => Promise<void> | void;
  // When set, each opening filters to this tracker (and every event type), so
  // a click on one tracker's change shows that tracker's history.
  trackerId?: number;
}

export const GroupEventHistoryDrawer: FC<GroupEventHistoryDrawerProps> = ({
  isOpen,
  onClose,
  events,
  trackers,
  onEventUpdated,
  trackerId,
}) => {
  const [selectedTrackerId, setSelectedTrackerId] = useState<number | "all">("all");
  const [selectedType, setSelectedType] = useState<GroupEventType | "all">("all");
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Applies trackerId as the drawer opens. Set during render rather than in an
  // effect, so the first frame already shows the filtered list.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen && trackerId !== undefined) {
      setSelectedTrackerId(trackerId);
      setSelectedType("all");
      setEditingEventId(null);
    }
  }

  // Lookup tracker map by id
  const trackerMap = useMemo(() => {
    const map = new Map<number, { tracker: Tracker }>();
    trackers.forEach((tracker) => map.set(tracker.id, { tracker }));
    return map;
  }, [trackers]);
  const colors = useMemo(() => trackerColors(trackers), [trackers]);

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
  const handleDelete = async (id: number) => {
    setErrorMsg(null);

    try {
      await deleteGroupEvent(id);
      await onEventUpdated();
      if (editingEventId === id) setEditingEventId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete group event";
      setErrorMsg(msg);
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
      icon={<ClockIcon className="w-5 h-5" />}
    >
      {/* Error banner */}
      {errorMsg && (
        <Alert tone="error" className="mx-5 mt-3" onDismiss={() => setErrorMsg(null)}>
          {errorMsg}
        </Alert>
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
                slug: t.slug,
                label: t.definition?.abbr,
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
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedTrackerId("all");
              setSelectedType("all");
            }}
          >
            Clear Filters
          </Button>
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
            const color = colors.get(ev.tracker_id) ?? "var(--fg-muted)";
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
                    <IconButton
                      variant={isEditing ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setEditingEventId(isEditing ? null : ev.id)}
                      aria-pressed={isEditing}
                      aria-label="Edit event"
                      icon={<PencilIcon />}
                    />

                    {/* In-Button Confirm Delete */}
                    <ConfirmIconButton
                      quiet
                      size="sm"
                      label="Delete event"
                      confirmLabel="Click the tick to confirm deletion"
                      icon={<TrashIcon />}
                      onConfirm={() => handleDelete(ev.id)}
                    />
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
