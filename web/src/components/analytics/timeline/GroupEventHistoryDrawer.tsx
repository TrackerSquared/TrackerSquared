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
  trackerSlug?: string;
}

export const GroupEventHistoryDrawer: FC<GroupEventHistoryDrawerProps> = ({
  isOpen,
  onClose,
  events,
  trackers,
  onEventUpdated,
  trackerSlug,
}) => {
  // The tracker to show, by slug; empty for every tracker (never a valid slug).
  const [selectedTrackerSlug, setSelectedTrackerSlug] = useState("");
  const [selectedType, setSelectedType] = useState<GroupEventType | "all">("all");
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Applies trackerSlug as the drawer opens. Set during render rather than in an
  // effect, so the first frame already shows the filtered list.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen && trackerSlug !== undefined) {
      setSelectedTrackerSlug(trackerSlug);
      setSelectedType("all");
      setEditingEventId(null);
    }
  }

  // Lookup tracker map by slug
  const trackerMap = useMemo(() => {
    const map = new Map<string, { tracker: Tracker }>();
    trackers.forEach((tracker) => map.set(tracker.slug, { tracker }));
    return map;
  }, [trackers]);
  const colors = useMemo(() => trackerColors(trackers), [trackers]);

  // Filtered & sorted events list (newest first)
  const filteredEvents = useMemo(() => {
    let list = [...events];

    if (selectedTrackerSlug !== "") {
      list = list.filter((ev) => ev.tracker_slug === selectedTrackerSlug);
    }

    if (selectedType !== "all") {
      list = list.filter((ev) => ev.event_type === selectedType);
    }

    return list.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [events, selectedTrackerSlug, selectedType]);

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


  const isFiltered = selectedTrackerSlug !== "" || selectedType !== "all";

  return (
    <Drawer
      isOpen={isOpen}
      // While an event is being edited, closing cancels the edit first.
      onClose={editingEventId ? () => setEditingEventId(null) : onClose}
      width="lg"
      title={
        <span className="flex items-center gap-2">
          <span>Group Event History</span>
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-soft text-accent-fg border border-accent-line">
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
      <div className="px-5 py-3 border-b border-line-subtle bg-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <TrackerSelect
            value={selectedTrackerSlug}
            onChange={(v) => setSelectedTrackerSlug(String(v))}
            items={trackers.map((t) => {
              const count = events.filter((e) => e.tracker_slug === t.slug).length;
              return {
                value: t.slug,
                name: t.name,
                slug: t.slug,
                label: t.definition?.abbr,
                meta: count,
              };
            })}
            allOption={{ value: "", label: `All Trackers (${events.length})` }}
            heading="Filter by tracker"
            highlighted={selectedTrackerSlug !== ""}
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
              setSelectedTrackerSlug("");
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
          <div className="text-center py-12 px-4 rounded-2xl border-2 border-dashed border-line">
            <p className="text-sm font-semibold text-fg-muted">
              No group events found
            </p>
            <p className="text-xs text-fg-subtle mt-1">
              {isFiltered
                ? "Try clearing your filters to see more events."
                : "Group progression events will appear here once recorded."}
            </p>
          </div>
        ) : (
          filteredEvents.map((ev) => {
            const trackerInfo = trackerMap.get(ev.tracker_slug);
            const trackerName = trackerInfo?.tracker.name || ev.tracker_slug;
            const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
            const color = colors.get(ev.tracker_slug) ?? "var(--fg-muted)";
            const badge = getEventBadgeInfo(ev.event_type);
            const isEditing = editingEventId === ev.id;
            const eventDate = new Date(ev.timestamp);

            return (
              <div
                key={ev.id}
                className={`rounded-2xl p-3.5 bg-surface border transition-all ${
                  isEditing
                    ? "border-focus shadow-md ring-1 ring-focus/30"
                    : "border-line shadow-xs hover:border-line-emphasis"
                }`}
              >
                {/* Event Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-xs font-bold text-fg truncate">
                      {trackerName} ({trackerAbbr})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-3xs font-semibold border ${badge.bgClass}`}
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
                  <div className="font-semibold text-fg flex items-center gap-1.5">
                    {ev.from_group ? (
                      <>
                        <span className="text-fg-muted">
                          {ev.from_group}
                        </span>
                        <span className="text-fg-subtle">→</span>
                        <span className="text-accent-fg font-bold">
                          {ev.to_group}
                        </span>
                      </>
                    ) : (
                      <span>
                        Placed in <span className="tone-rank text-tone-fg font-bold">{ev.to_group}</span>
                      </span>
                    )}
                  </div>
                  <span className="text-2xs text-fg-subtle font-medium">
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
