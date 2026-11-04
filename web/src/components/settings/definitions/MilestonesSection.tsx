import { useState } from "react";
import type { MilestoneFormState, UnlockFormItem } from "./definitionTypes";
import { UNLOCK_PRESETS } from "./definitionTypes";
import { CustomSelect } from "../../common/CustomSelect";

interface MilestonesSectionProps {
    milestones: MilestoneFormState[];
    setMilestones: React.Dispatch<React.SetStateAction<MilestoneFormState[]>>;
}

export function MilestonesSection({ milestones, setMilestones }: MilestonesSectionProps) {
    const [editingUnlocksIdx, setEditingUnlocksIdx] = useState<number | null>(null);

    const handleAddMilestone = () => {
        const newMilestone: MilestoneFormState = {
            id: `ms-${Date.now()}-${Math.random()}`,
            name: "",
            requirements: {
                upload: "",
                ratio: "",
                seedsize: "",
                account_age: "",
                download: "",
                uploads: "",
                bonus_points: "",
            },
            unlocks: [],
        };
        setMilestones([...milestones, newMilestone]);
    };

    const handleUpdateMilestone = (idx: number, patch: Partial<MilestoneFormState>) => {
        setMilestones((prev) => {
            const next = [...prev];
            if (next[idx]) {
                next[idx] = { ...next[idx], ...patch };
            }
            return next;
        });
    };

    const handleUpdateRequirements = (idx: number, reqPatch: Partial<MilestoneFormState["requirements"]>) => {
        setMilestones((prev) => {
            const next = [...prev];
            if (next[idx]) {
                next[idx] = {
                    ...next[idx],
                    requirements: { ...next[idx].requirements, ...reqPatch },
                };
            }
            return next;
        });
    };

    const handleDeleteMilestone = (idx: number) => {
        setMilestones((prev) => prev.filter((_, i) => i !== idx));
    };

    const activeMilestoneForUnlocks = editingUnlocksIdx !== null ? milestones[editingUnlocksIdx] : null;

    const handleAddUnlock = (msIdx: number) => {
        const newUnlock: UnlockFormItem = {
            id: `ms-unl-${Date.now()}-${Math.random()}`,
            type: "inviteForums",
        };
        const ms = milestones[msIdx];
        if (!ms) return;
        handleUpdateMilestone(msIdx, {
            unlocks: [...(ms.unlocks || []), newUnlock],
        });
    };

    const handleUpdateUnlock = (msIdx: number, unlockId: string, patch: Partial<UnlockFormItem>) => {
        const ms = milestones[msIdx];
        if (!ms) return;
        const updated = (ms.unlocks || []).map((u) => (u.id === unlockId ? { ...u, ...patch } : u));
        handleUpdateMilestone(msIdx, { unlocks: updated });
    };

    const handleDeleteUnlock = (msIdx: number, unlockId: string) => {
        const ms = milestones[msIdx];
        if (!ms) return;
        const filtered = (ms.unlocks || []).filter((u) => u.id !== unlockId);
        handleUpdateMilestone(msIdx, { unlocks: filtered });
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Tracker Milestones & Achievements
                </h5>
                <button
                    type="button"
                    onClick={handleAddMilestone}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    Add Milestone
                </button>
            </div>

            {milestones.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">No Milestones Configured</p>
                    <div className="pt-1">
                        <button
                            type="button"
                            onClick={handleAddMilestone}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            + Add First Milestone
                        </button>
                    </div>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                                <th className="py-2.5 px-3 min-w-[180px]">Milestone Name</th>
                                <th className="py-2.5 px-2 w-28">Upload Req</th>
                                <th className="py-2.5 px-2 w-24">Ratio Req</th>
                                <th className="py-2.5 px-2 w-28">Seedsize Req</th>
                                <th className="py-2.5 px-2 w-24">Account Age</th>
                                <th className="py-2.5 px-2 w-28 text-center">Unlocks</th>
                                <th className="py-2.5 px-3 w-16 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                            {milestones.map((ms, idx) => {
                                const unlockCount = (ms.unlocks || []).length;
                                return (
                                    <tr
                                        key={ms.id}
                                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        {/* Name */}
                                        <td className="py-2 px-3">
                                            <input
                                                type="text"
                                                value={ms.name}
                                                onChange={(e) => handleUpdateMilestone(idx, { name: e.target.value })}
                                                className="w-full px-2.5 py-1 text-xs font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Upload */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={ms.requirements.upload}
                                                onChange={(e) =>
                                                    handleUpdateRequirements(idx, { upload: e.target.value })
                                                }
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Ratio */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={ms.requirements.ratio}
                                                onChange={(e) =>
                                                    handleUpdateRequirements(idx, { ratio: e.target.value })
                                                }
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Seedsize */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={ms.requirements.seedsize}
                                                onChange={(e) =>
                                                    handleUpdateRequirements(idx, { seedsize: e.target.value })
                                                }
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Account Age */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={ms.requirements.account_age}
                                                onChange={(e) =>
                                                    handleUpdateRequirements(idx, { account_age: e.target.value })
                                                }
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Perks Badge Button */}
                                        <td className="py-2 px-2 text-center">
                                            {unlockCount > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/60"
                                                    title={`${unlockCount} Unlocks`}
                                                >
                                                    {unlockCount} Unlocks
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Unlock"
                                                >
                                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                                    </svg>
                                                </button>
                                            )}
                                        </td>

                                        {/* Actions */}
                                        <td className="py-2 px-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteMilestone(idx)}
                                                className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                                title="Delete milestone"
                                            >
                                                ✕
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* UNLOCKS / PERKS MODAL FOR MILESTONE */}
            {activeMilestoneForUnlocks && editingUnlocksIdx !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-lg w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                Unlocks for Milestone: {activeMilestoneForUnlocks.name || "Untitled Milestone"}
                            </h4>
                            <button
                                type="button"
                                onClick={() => setEditingUnlocksIdx(null)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                            {(activeMilestoneForUnlocks.unlocks || []).length === 0 ? (
                                <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                                    No privileges configured for this milestone yet.
                                </div>
                            ) : (
                                (activeMilestoneForUnlocks.unlocks || []).map((unlock) => (
                                    <div
                                        key={unlock.id}
                                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 space-y-2"
                                    >
                                        <div className="flex items-center gap-2">
                                            <div className="flex-1">
                                                <CustomSelect
                                                    value={
                                                        UNLOCK_PRESETS.some((p) => p.value === unlock.type)
                                                            ? unlock.type
                                                            : "custom"
                                                    }
                                                    onChange={(val) => {
                                                        handleUpdateUnlock(
                                                            editingUnlocksIdx,
                                                            unlock.id,
                                                            { type: val === "custom" ? "" : val }
                                                        );
                                                    }}
                                                    options={UNLOCK_PRESETS}
                                                    className="w-full"
                                                />
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleDeleteUnlock(editingUnlocksIdx, unlock.id)
                                                }
                                                className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                                title="Delete perk"
                                            >
                                                ✕
                                            </button>
                                        </div>

                                        {!UNLOCK_PRESETS.some((p) => p.value === unlock.type) && (
                                            <input
                                                type="text"
                                                value={unlock.type}
                                                onChange={(e) =>
                                                    handleUpdateUnlock(editingUnlocksIdx, unlock.id, {
                                                        type: e.target.value,
                                                    })
                                                }
                                                placeholder="Custom perk identifier"
                                                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                            />
                                        )}

                                        <div className="flex items-center justify-between gap-4 pt-1">
                                            <div className="flex items-center gap-2">
                                                <label className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                                                    Count / Quantity:
                                                </label>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    value={unlock.count ?? ""}
                                                    onChange={(e) =>
                                                        handleUpdateUnlock(editingUnlocksIdx, unlock.id, {
                                                            count: e.target.value ? parseInt(e.target.value, 10) : undefined,
                                                        })
                                                    }
                                                    placeholder="e.g. 1"
                                                    className="w-16 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                                />
                                            </div>

                                            <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(unlock.one_time)}
                                                    onChange={(e) =>
                                                        handleUpdateUnlock(editingUnlocksIdx, unlock.id, {
                                                            one_time: e.target.checked,
                                                        })
                                                    }
                                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                                />
                                                <span>One-time award</span>
                                            </label>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                            <button
                                type="button"
                                onClick={() => handleAddUnlock(editingUnlocksIdx)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-xs font-semibold cursor-pointer"
                            >
                                + Add Unlock
                            </button>
                            <button
                                type="button"
                                onClick={() => setEditingUnlocksIdx(null)}
                                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
