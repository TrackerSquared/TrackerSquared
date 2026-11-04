import { useState, useMemo, type FC, type FormEvent } from "react";
import type { GroupEvent, GroupEventType, Tracker } from "../../../types/tracker";
import type { UpdateGroupEventInput } from "../../../api/progression";
import { CustomSelect } from "../../common/CustomSelect";

interface GroupEventEditFormProps {
  event: GroupEvent;
  tracker?: Tracker;
  onSave: (updated: UpdateGroupEventInput) => Promise<void>;
  onCancel: () => void;
  isSaving?: boolean;
}

function toDatetimeLocalString(date: Date): string {
  const d = new Date(date);
  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export const GroupEventEditForm: FC<GroupEventEditFormProps> = ({
  event,
  tracker,
  onSave,
  onCancel,
  isSaving = false,
}) => {
  const availableGroups = useMemo(() => {
    return tracker?.definition?.user_groups || [];
  }, [tracker]);

  const [timestampStr, setTimestampStr] = useState(() =>
    toDatetimeLocalString(event.timestamp)
  );

  const [fromGroup, setFromGroup] = useState<string>(event.from_group || "");
  const [toGroup, setToGroup] = useState<string>(event.to_group || "");
  const [eventType, setEventType] = useState<GroupEventType>(event.event_type);

  // Custom text fallback toggles if rank isn't in predefined groups
  const isFromInList = availableGroups.some(
    (g) => g.name.toLowerCase() === (event.from_group || "").toLowerCase()
  );
  const isToInList = availableGroups.some(
    (g) => g.name.toLowerCase() === event.to_group.toLowerCase()
  );

  const [isCustomFrom, setIsCustomFrom] = useState(
    Boolean(event.from_group && !isFromInList)
  );
  const [isCustomTo, setIsCustomTo] = useState(
    Boolean(event.to_group && !isToInList)
  );

  // Smart auto-detection of event_type based on tiers
  const handleFromChange = (newFrom: string) => {
    setFromGroup(newFrom);
    if (!newFrom) {
      setEventType("initial");
      return;
    }

    const fromDef = availableGroups.find(
      (g) => g.name.toLowerCase() === newFrom.toLowerCase()
    );
    const toDef = availableGroups.find(
      (g) => g.name.toLowerCase() === toGroup.toLowerCase()
    );

    if (fromDef && toDef) {
      if (toDef.tier > fromDef.tier) setEventType("promotion");
      else if (toDef.tier < fromDef.tier) setEventType("demotion");
      else setEventType("promotion");
    } else if (eventType === "initial") {
      setEventType("promotion");
    }
  };

  const handleToChange = (newTo: string) => {
    setToGroup(newTo);
    if (!fromGroup) {
      setEventType("initial");
      return;
    }

    const fromDef = availableGroups.find(
      (g) => g.name.toLowerCase() === fromGroup.toLowerCase()
    );
    const toDef = availableGroups.find(
      (g) => g.name.toLowerCase() === newTo.toLowerCase()
    );

    if (fromDef && toDef) {
      if (toDef.tier > fromDef.tier) setEventType("promotion");
      else if (toDef.tier < fromDef.tier) setEventType("demotion");
      else setEventType("promotion");
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!toGroup.trim()) return;

    const parsedDate = new Date(timestampStr);
    if (isNaN(parsedDate.getTime())) return;

    await onSave({
      tracker_id: event.tracker_id,
      from_group: fromGroup.trim() ? fromGroup.trim() : null,
      to_group: toGroup.trim(),
      event_type: eventType,
      timestamp: parsedDate,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-blue-200/80 dark:border-blue-900/60 shadow-xs space-y-3 text-left mt-2 select-none"
    >
      <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-700/80">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5 text-blue-500" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
          </svg>
          Edit Group Event
        </span>
        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
          ID: {event.id}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {/* Timestamp */}
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Date & Time
          </label>
          <input
            type="datetime-local"
            value={timestampStr}
            onChange={(e) => setTimestampStr(e.target.value)}
            required
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500/50"
          />
        </div>

        {/* Event Type */}
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Event Type
          </label>
          <CustomSelect<GroupEventType>
            value={eventType}
            onChange={setEventType}
            options={[
              { value: "promotion", label: "Promotion" },
              { value: "demotion", label: "Demotion" },
              { value: "initial", label: "Initial Placement" },
            ]}
            className="w-full"
          />
        </div>

        {/* From Group */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              From Rank
            </label>
            <button
              type="button"
              onClick={() => {
                setIsCustomFrom(!isCustomFrom);
                if (isCustomFrom) setFromGroup("");
              }}
              className="text-[10px] text-blue-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium"
            >
              {isCustomFrom ? "Use rank list" : "Custom text"}
            </button>
          </div>

          {isCustomFrom ? (
            <input
              type="text"
              placeholder="e.g. User, Power User, or empty for None"
              value={fromGroup}
              onChange={(e) => handleFromChange(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/50"
            />
          ) : (
            <CustomSelect
              value={fromGroup}
              onChange={handleFromChange}
              options={[
                { value: "", label: "(None - Initial Placement)" },
                ...availableGroups.map((g) => ({ value: g.name, label: g.name, meta: `Tier ${g.tier}` })),
              ]}
              className="w-full"
            />
          )}
        </div>

        {/* To Group */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              To Rank
            </label>
            <button
              type="button"
              onClick={() => setIsCustomTo(!isCustomTo)}
              className="text-[10px] text-blue-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium"
            >
              {isCustomTo ? "Use rank list" : "Custom text"}
            </button>
          </div>

          {isCustomTo ? (
            <input
              type="text"
              placeholder="e.g. Elite, VIP, Torrent Master"
              value={toGroup}
              onChange={(e) => handleToChange(e.target.value)}
              required
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/50"
            />
          ) : (
            <CustomSelect
              value={toGroup}
              onChange={handleToChange}
              placeholder="Select target rank..."
              options={availableGroups.map((g) => ({ value: g.name, label: g.name, meta: `Tier ${g.tier}` }))}
              className="w-full"
            />
          )}
        </div>
      </div>

      {/* Buttons */}
      <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200 dark:border-slate-700/80">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSaving || !toGroup.trim()}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs hover:shadow-sm cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {isSaving ? (
            <>
              <span className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <span>Save Changes</span>
          )}
        </button>
      </div>
    </form>
  );
};
