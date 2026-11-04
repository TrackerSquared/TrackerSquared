/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useMemo, useEffect } from "react";
import type { Tracker, TargetProgression, TargetType, Target } from "../../types/tracker";
import { Drawer } from "../common/Drawer";
import { TrackerSelect } from "../common/TrackerSelect";
import { DRAWER_BODY_CLASS, DRAWER_FOOTER_CLASS } from "../common/drawerStyles";
import { createTrackerTarget } from "../../api/progression";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import {
  UserGroupBadgeIcon,
  MilestoneSignpostIcon,
  PerkUnlockIcon,
} from "../tracker/ProgressionIcons";

export interface AddTargetDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  trackers: Tracker[];
  existingTargets: TargetProgression[];
  onTargetCreated: (target: Target) => void;
}

const TARGET_ICON = (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
  </svg>
);

// Pin a user group, milestone or unlock as a target. The drawer stays mounted
// so it can slide out; the form only mounts while open, so it starts empty.
export function AddTargetDrawer(props: AddTargetDrawerProps) {
  return (
    <Drawer
      isOpen={props.isOpen}
      onClose={props.onClose}
      width="lg"
      title="Set Progression Target"
      description="Pin a promotion, milestone or unlock to track its progress."
      icon={TARGET_ICON}
    >
      {props.isOpen && <AddTargetForm {...props} />}
    </Drawer>
  );
}

function AddTargetForm({
  onClose,
  trackers,
  existingTargets,
  onTargetCreated,
}: AddTargetDrawerProps) {
  const [selectedTrackerId, setSelectedTrackerId] = useState<number | null>(null);
  const [targetType, setTargetType] = useState<"user_group" | "milestone" | "unlock">("user_group");
  const [selectedRef, setSelectedRef] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start on the first tracker alphabetically, matching the picker's order.
  useEffect(() => {
    if (trackers.length > 0 && selectedTrackerId == null) {
      const first = [...trackers].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))[0];
      setSelectedTrackerId(first.id);
    }
  }, [trackers, selectedTrackerId]);

  // Reset selectedRef when tracker or type changes
  useEffect(() => {
    setSelectedRef("");
    setError(null);
  }, [selectedTrackerId, targetType]);

  const selectedTracker = useMemo(() => {
    return trackers.find((t) => t.id === selectedTrackerId) || null;
  }, [trackers, selectedTrackerId]);


  // Extract available items based on tracker definition and selected type
  const availableItems = useMemo(() => {
    if (!selectedTracker?.definition) return [];

    if (targetType === "user_group") {
      const groups = selectedTracker.definition.user_groups || [];
      return groups.map((g) => ({
        id: g.name,
        name: g.name,
        subtitle: g.track ? `Tier ${g.tier} · ${g.track}` : `Tier ${g.tier}`,
        isPinned: existingTargets.some(
          (t) => t.tracker_id === selectedTracker.id && t.target_type === "user_group" && t.target_ref === g.name
        ),
      }));
    }

    if (targetType === "milestone") {
      const milestones = selectedTracker.definition.milestones || [];
      return milestones.map((m) => ({
        id: m.name,
        name: m.name,
        subtitle: "Milestone",
        isPinned: existingTargets.some(
          (t) => t.tracker_id === selectedTracker.id && t.target_type === "milestone" && t.target_ref === m.name
        ),
      }));
    }

    if (targetType === "unlock") {
      const groups = selectedTracker.definition.user_groups || [];
      const unlockMap = new Map<string, { type: string; count?: number; title: string }>();
      for (const g of groups) {
        if (g.unlocks) {
          for (const u of g.unlocks) {
            if (!unlockMap.has(u.type)) {
              const info = getUnlockInfo(u);
              unlockMap.set(u.type, { ...u, title: info.title });
            }
          }
        }
      }
      return Array.from(unlockMap.values()).map((u) => ({
        id: u.type,
        name: u.type === "inviteForums" && selectedTracker ? `${selectedTracker.name} Invite Forums` : u.title,
        subtitle: `Perk (${u.type})`,
        unlockType: u.type,
        isPinned: existingTargets.some(
          (t) => t.tracker_id === selectedTracker.id && t.target_type === "unlock" && t.target_ref === u.type
        ),
      }));
    }

    return [];
  }, [selectedTracker, targetType, existingTargets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTrackerId == null || !selectedRef) {
      setError("Please select a tracker and target goal.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const newTarget = await createTrackerTarget(selectedTrackerId, {
        target_type: targetType as TargetType,
        target_ref: selectedRef,
      });
      onTargetCreated(newTarget);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to set target";
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
        <div className={`${DRAWER_BODY_CLASS} space-y-5`}>
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {error}
          </div>
        )}

        {/* Step 1: Select Tracker */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            1. Select Tracker
          </label>
          <TrackerSelect
            value={selectedTrackerId ?? ""}
            onChange={(v) => setSelectedTrackerId(Number(v))}
            items={trackers.map((t) => ({ value: t.id, name: t.name, slug: t.slug, label: t.definition?.abbr }))}
            searchable
            size="md"
            className="w-full"
          />
        </div>

        {/* Step 2: Target Type Tabs */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            2. Goal Type
          </label>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setTargetType("user_group")}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                targetType === "user_group"
                  ? "bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <UserGroupBadgeIcon className="w-3.5 h-3.5" />
              <span>User Group</span>
            </button>
            <button
              type="button"
              onClick={() => setTargetType("milestone")}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                targetType === "milestone"
                  ? "bg-white dark:bg-slate-700 text-purple-700 dark:text-purple-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <MilestoneSignpostIcon className="w-3.5 h-3.5" />
              <span>Milestone</span>
            </button>
            <button
              type="button"
              onClick={() => setTargetType("unlock")}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                targetType === "unlock"
                  ? "bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <PerkUnlockIcon className="w-3.5 h-3.5" />
              <span>Perk Unlock</span>
            </button>
          </div>
        </div>

        {/* Step 3: Select Item (Stable fixed height container to prevent resize jump) */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            3. Choose Target
          </label>

          <div className="h-56 overflow-y-auto space-y-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            {availableItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-1.5 text-slate-400 dark:text-slate-500">
                <span className="w-8 h-8 rounded-lg bg-slate-200/60 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                  {targetType === "user_group" ? (
                    <UserGroupBadgeIcon className="w-4 h-4" />
                  ) : targetType === "milestone" ? (
                    <MilestoneSignpostIcon className="w-4 h-4" />
                  ) : (
                    <PerkUnlockIcon className="w-4 h-4" />
                  )}
                </span>
                <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  No {targetType.replace("_", " ")} definitions found
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  This tracker does not have any {targetType.replace("_", " ")} items configured.
                </p>
              </div>
            ) : (
              availableItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => !item.isPinned && setSelectedRef(item.id)}
                  className={`p-2.5 rounded-lg flex items-center justify-between transition-all select-none ${
                    item.isPinned
                      ? "opacity-45 bg-slate-100 dark:bg-slate-800/30 cursor-not-allowed"
                      : selectedRef === item.id
                      ? "bg-blue-50 dark:bg-blue-950/60 border border-blue-500/40 text-blue-900 dark:text-blue-100 font-semibold shadow-2xs cursor-pointer"
                      : "hover:bg-white dark:hover:bg-slate-800 cursor-pointer border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {targetType === "user_group" && (
                      <UserGroupBadgeIcon className="w-4 h-4 text-blue-500 shrink-0" />
                    )}
                    {targetType === "milestone" && (
                      <MilestoneSignpostIcon className="w-4 h-4 text-purple-500 shrink-0" />
                    )}
                    {targetType === "unlock" && (
                      <PerkUnlockIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{item.subtitle}</div>
                    </div>
                  </div>

                  {item.isPinned ? (
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                      Already Pinned
                    </span>
                  ) : (
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        selectedRef === item.id
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {selectedRef === item.id && (
                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        </div>

        <div className={`${DRAWER_FOOTER_CLASS} justify-end`}>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedRef || isSubmitting}
            className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-xl shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            {isSubmitting ? "Setting Target..." : "Pin Target"}
          </button>
        </div>
      </form>
  );
}
