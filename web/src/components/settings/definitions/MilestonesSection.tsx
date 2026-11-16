import { useState } from "react";
import type { MilestoneFormState, UnlockFormItem } from "./definitionTypes";
import { UNLOCK_PRESETS } from "./definitionTypes";
import { CustomSelect } from "../../common/CustomSelect";
import { Button } from "../../ui/Button";
import { PlusIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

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
                <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                    Tracker Milestones & Achievements
                </h5>
                <Button
                    className="self-start sm:self-auto"
                    size="sm"
                    icon={<PlusIcon />}
                    onClick={handleAddMilestone}
                >
                    Add Milestone
                </Button>
            </div>

            {milestones.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-line bg-well text-center space-y-2">
                    <p className="text-xs font-bold text-fg">No Milestones Configured</p>
                    <div className="pt-1">
                        <Button
                            variant="primary"
                            size="sm"
                            icon={<PlusIcon />}
                            onClick={handleAddMilestone}
                        >
                            Add First Milestone
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-line shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-well border-b border-line-strong text-fg-secondary font-semibold text-[11px]">
                                <th className="py-2.5 px-3 min-w-[180px]">Milestone Name</th>
                                <th className="py-2.5 px-2 w-28">Upload Req</th>
                                <th className="py-2.5 px-2 w-24">Ratio Req</th>
                                <th className="py-2.5 px-2 w-28">Seedsize Req</th>
                                <th className="py-2.5 px-2 w-24">Account Age</th>
                                <th className="py-2.5 px-2 w-28 text-center">Unlocks</th>
                                <th className="py-2.5 px-3 w-16 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle bg-surface">
                            {milestones.map((ms, idx) => {
                                const unlockCount = (ms.unlocks || []).length;
                                return (
                                    <tr
                                        key={ms.id}
                                        className="hover:bg-muted transition-colors"
                                    >
                                        {/* Name */}
                                        <td className="py-2 px-3">
                                            <input
                                                type="text"
                                                value={ms.name}
                                                onChange={(e) => handleUpdateMilestone(idx, { name: e.target.value })}
                                                className={`${inputClass("sm")} w-full font-semibold`}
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
                                                className={`${inputClass("sm")} w-full font-mono`}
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
                                                className={`${inputClass("sm")} w-full font-mono`}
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
                                                className={`${inputClass("sm")} w-full font-mono`}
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
                                                className={`${inputClass("sm")} w-full font-mono`}
                                            />
                                        </td>

                                        {/* Perks Badge Button */}
                                        <td className="py-2 px-2 text-center">
                                            {unlockCount > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border bg-accent-soft text-accent-strong border-accent-line hover:bg-accent-line"
                                                    title={`${unlockCount} Unlocks`}
                                                >
                                                    {unlockCount} Unlocks
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="p-1 rounded text-fg-subtle hover:text-fg-secondary hover:bg-muted transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Unlock"
                                                >
                                                    <PlusIcon className="w-3.5 h-3.5" strokeWidth={2.5} />
                                                </button>
                                            )}
                                        </td>

                                        {/* Actions */}
                                        <td className="py-2 px-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteMilestone(idx)}
                                                className="p-1 rounded text-fg-subtle hover:text-danger-fg cursor-pointer"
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
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-surface rounded-2xl border border-line shadow-xl max-w-lg w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-line-subtle">
                            <h4 className="text-sm font-bold text-fg">
                                Unlocks for Milestone: {activeMilestoneForUnlocks.name || "Untitled Milestone"}
                            </h4>
                            <button
                                type="button"
                                onClick={() => setEditingUnlocksIdx(null)}
                                className="text-fg-subtle hover:text-fg-secondary p-1"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                            {(activeMilestoneForUnlocks.unlocks || []).length === 0 ? (
                                <div className="p-6 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                                    No privileges configured for this milestone yet.
                                </div>
                            ) : (
                                (activeMilestoneForUnlocks.unlocks || []).map((unlock) => (
                                    <div
                                        key={unlock.id}
                                        className="p-3 rounded-xl border border-line-strong bg-well space-y-2"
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
                                                className="p-1.5 text-fg-subtle hover:text-danger-fg cursor-pointer"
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
                                                className={`${inputClass("sm")} w-full font-mono`}
                                            />
                                        )}

                                        <div className="flex items-center justify-between gap-4 pt-1">
                                            <div className="flex items-center gap-2">
                                                <label className="text-[11px] text-fg-secondary font-medium">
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
                                                    className={`${inputClass("sm")} w-16`}
                                                />
                                            </div>

                                            <label className="flex items-center gap-1.5 text-[11px] text-fg-secondary cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(unlock.one_time)}
                                                    onChange={(e) =>
                                                        handleUpdateUnlock(editingUnlocksIdx, unlock.id, {
                                                            one_time: e.target.checked,
                                                        })
                                                    }
                                                    className="rounded border-line-emphasis accent-accent focus:ring-focus"
                                                />
                                                <span>One-time award</span>
                                            </label>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-line-subtle">
                            <Button
                                size="sm"
                                icon={<PlusIcon />}
                                onClick={() => handleAddUnlock(editingUnlocksIdx)}
                            >
                                Add Unlock
                            </Button>
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => setEditingUnlocksIdx(null)}
                            >
                                Done
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
