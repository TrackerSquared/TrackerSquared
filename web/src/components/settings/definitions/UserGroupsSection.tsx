import { useState } from "react";
import type { UserGroupFormState, UnlockFormItem } from "./definitionTypes";
import { UNLOCK_PRESETS } from "./definitionTypes";
import { CustomSelect } from "../../common/CustomSelect";
import { Button } from "../../ui/Button";
import { PlusIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

interface UserGroupsSectionProps {
    groups: UserGroupFormState[];
    setGroups: React.Dispatch<React.SetStateAction<UserGroupFormState[]>>;
}

export function UserGroupsSection({ groups, setGroups }: UserGroupsSectionProps) {
    const [editingUnlocksIdx, setEditingUnlocksIdx] = useState<number | null>(null);
    const [editingDemotionIdx, setEditingDemotionIdx] = useState<number | null>(null);

    const handleAddGroup = () => {
        const nextTier = groups.length > 0 ? Math.max(...groups.map((g) => g.tier)) + 1 : 0;
        const newGroup: UserGroupFormState = {
            id: `ug-${Date.now()}-${Math.random()}`,
            name: "",
            tier: nextTier,
            track: "",
            requirements: {
                upload: "",
                ratio: "",
                seedsize: "",
                account_age: "",
                download: "",
                uploads: "",
                bonus_points: "",
            },
            demotion: {
                max_ratio: "",
                ratio: "",
                upload: "",
            },
            unlocks: [],
        };
        setGroups([...groups, newGroup]);
    };

    const handleUpdateGroup = (idx: number, patch: Partial<UserGroupFormState>) => {
        setGroups((prev) => {
            const next = [...prev];
            if (next[idx]) {
                next[idx] = { ...next[idx], ...patch };
            }
            return next;
        });
    };

    const handleUpdateRequirements = (idx: number, reqPatch: Partial<UserGroupFormState["requirements"]>) => {
        setGroups((prev) => {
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

    const handleUpdateDemotion = (idx: number, demPatch: Partial<UserGroupFormState["demotion"]>) => {
        setGroups((prev) => {
            const next = [...prev];
            if (next[idx]) {
                next[idx] = {
                    ...next[idx],
                    demotion: { ...next[idx].demotion, ...demPatch },
                };
            }
            return next;
        });
    };

    const handleDeleteGroup = (idx: number) => {
        setGroups((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleMoveGroup = (idx: number, direction: "up" | "down") => {
        if ((direction === "up" && idx === 0) || (direction === "down" && idx === groups.length - 1)) return;
        const targetIdx = direction === "up" ? idx - 1 : idx + 1;
        setGroups((prev) => {
            const next = [...prev];
            const temp = next[idx];
            next[idx] = next[targetIdx];
            next[targetIdx] = temp;
            return next;
        });
    };

    // Unlock management for active group
    const activeGroupForUnlocks = editingUnlocksIdx !== null ? groups[editingUnlocksIdx] : null;
    const activeGroupForDemotion = editingDemotionIdx !== null ? groups[editingDemotionIdx] : null;

    const handleAddUnlock = (groupIdx: number) => {
        const newUnlock: UnlockFormItem = {
            id: `unl-${Date.now()}-${Math.random()}`,
            type: "inviteForums",
        };
        const group = groups[groupIdx];
        if (!group) return;
        handleUpdateGroup(groupIdx, {
            unlocks: [...(group.unlocks || []), newUnlock],
        });
    };

    const handleUpdateUnlock = (groupIdx: number, unlockId: string, patch: Partial<UnlockFormItem>) => {
        const group = groups[groupIdx];
        if (!group) return;
        const updated = (group.unlocks || []).map((u) => (u.id === unlockId ? { ...u, ...patch } : u));
        handleUpdateGroup(groupIdx, { unlocks: updated });
    };

    const handleDeleteUnlock = (groupIdx: number, unlockId: string) => {
        const group = groups[groupIdx];
        if (!group) return;
        const filtered = (group.unlocks || []).filter((u) => u.id !== unlockId);
        handleUpdateGroup(groupIdx, { unlocks: filtered });
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                    Rank Progression Ladder
                </h5>
                <Button
                    className="self-start sm:self-auto"
                    size="sm"
                    icon={<PlusIcon />}
                    onClick={handleAddGroup}
                >
                    Add User Group
                </Button>
            </div>

            {groups.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-line bg-well text-center space-y-2">
                    <p className="text-xs font-bold text-fg">No User Groups Configured</p>
                    <div className="pt-1">
                        <Button
                            variant="primary"
                            size="sm"
                            icon={<PlusIcon />}
                            onClick={handleAddGroup}
                        >
                            Add First Rank
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-line shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-well border-b border-line-strong text-fg-secondary font-semibold text-2xs">
                                <th className="py-2.5 px-3 w-16 text-center">Tier</th>
                                <th className="py-2.5 px-3 min-w-[150px]">Rank Name</th>
                                <th className="py-2.5 px-2 w-28">Track</th>
                                <th className="py-2.5 px-2 w-28">Min Upload</th>
                                <th className="py-2.5 px-2 w-24">Min Ratio</th>
                                <th className="py-2.5 px-2 w-28">Min Seedsize</th>
                                <th className="py-2.5 px-2 w-24">Account Age</th>
                                <th className="py-2.5 px-2 w-28 text-center">Perks</th>
                                <th className="py-2.5 px-2 w-28 text-center">Demotion</th>
                                <th className="py-2.5 px-3 w-20 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle bg-surface">
                            {groups.map((group, idx) => {
                                const unlockCount = (group.unlocks || []).length;
                                const hasDemotion = Boolean(
                                    group.demotion.max_ratio.trim() ||
                                    group.demotion.ratio.trim() ||
                                    group.demotion.upload.trim() ||
                                    Object.keys(group.extraDemotion ?? {}).length > 0
                                );

                                return (
                                    <tr
                                        key={group.id}
                                        className="hover:bg-muted transition-colors"
                                    >
                                        {/* Tier */}
                                        <td className="py-2 px-2 text-center">
                                            <input
                                                type="number"
                                                min={0}
                                                value={group.tier}
                                                onChange={(e) =>
                                                    handleUpdateGroup(idx, {
                                                        tier: parseInt(e.target.value, 10) || 0,
                                                    })
                                                }
                                                className={`${inputClass("sm")} w-12 text-center font-mono font-bold`}
                                            />
                                        </td>

                                        {/* Rank Name */}
                                        <td className="py-2 px-3">
                                            <input
                                                type="text"
                                                value={group.name}
                                                onChange={(e) => handleUpdateGroup(idx, { name: e.target.value })}
                                                className={`${inputClass("sm")} w-full font-semibold`}
                                            />
                                        </td>

                                        {/* Track */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={group.track}
                                                onChange={(e) => handleUpdateGroup(idx, { track: e.target.value })}
                                                className={`${inputClass("sm")} w-full`}
                                            />
                                        </td>

                                        {/* Upload */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={group.requirements.upload}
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
                                                value={group.requirements.ratio}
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
                                                value={group.requirements.seedsize}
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
                                                value={group.requirements.account_age}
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
                                                    className="px-2.5 py-1 rounded-md text-2xs font-semibold transition-colors cursor-pointer border bg-accent-soft text-accent-strong border-accent-line hover:bg-accent-line"
                                                    title={`${unlockCount} Perks`}
                                                >
                                                    {unlockCount} Perks
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="p-1 rounded text-fg-subtle hover:text-fg-secondary hover:bg-muted transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Perks"
                                                >
                                                    <PlusIcon className="w-3.5 h-3.5" strokeWidth={2.5} />
                                                </button>
                                            )}
                                        </td>

                                        {/* Demotion Badge Button */}
                                        <td className="py-2 px-2 text-center">
                                            {hasDemotion ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingDemotionIdx(idx)}
                                                    className="px-2.5 py-1 rounded-md text-2xs font-semibold transition-colors cursor-pointer border bg-warning-soft text-warning-strong border-warning-line hover:bg-warning-line"
                                                    title="Demotion Active"
                                                >
                                                    Demotion Active
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingDemotionIdx(idx)}
                                                    className="p-1 rounded text-fg-subtle hover:text-fg-secondary hover:bg-muted transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Demotion"
                                                >
                                                    <PlusIcon className="w-3.5 h-3.5" strokeWidth={2.5} />
                                                </button>
                                            )}
                                        </td>

                                        {/* Actions */}
                                        <td className="py-2 px-3 text-right">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    disabled={idx === 0}
                                                    onClick={() => handleMoveGroup(idx, "up")}
                                                    className="p-1 rounded text-fg-subtle hover:text-fg-secondary disabled:opacity-20 cursor-pointer"
                                                    title="Move up"
                                                >
                                                    ▲
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === groups.length - 1}
                                                    onClick={() => handleMoveGroup(idx, "down")}
                                                    className="p-1 rounded text-fg-subtle hover:text-fg-secondary disabled:opacity-20 cursor-pointer"
                                                    title="Move down"
                                                >
                                                    ▼
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteGroup(idx)}
                                                    className="p-1 rounded text-fg-subtle hover:text-danger-fg cursor-pointer"
                                                    title="Delete group"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* UNLOCKS / PERKS MODAL */}
            {activeGroupForUnlocks && editingUnlocksIdx !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-surface rounded-2xl border border-line shadow-xl max-w-lg w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-line-subtle">
                            <h4 className="text-sm font-bold text-fg">
                                Privileges & Perks: {activeGroupForUnlocks.name || `Tier ${activeGroupForUnlocks.tier}`}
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
                            {(activeGroupForUnlocks.unlocks || []).length === 0 ? (
                                <div className="p-6 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                                    No privileges configured for this rank yet.
                                </div>
                            ) : (
                                (activeGroupForUnlocks.unlocks || []).map((unlock) => (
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
                                                <label className="text-2xs text-fg-secondary font-medium">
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
                                                    placeholder="e.g. 2"
                                                    className={`${inputClass("sm")} w-16`}
                                                />
                                            </div>

                                            <label className="flex items-center gap-1.5 text-2xs text-fg-secondary cursor-pointer select-none">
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
                                Add Perk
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

            {/* DEMOTION CRITERIA MODAL */}
            {activeGroupForDemotion && editingDemotionIdx !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-surface rounded-2xl border border-line shadow-xl max-w-md w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-line-subtle">
                            <h4 className="text-sm font-bold text-fg">
                                Demotion Rules: {activeGroupForDemotion.name || `Tier ${activeGroupForDemotion.tier}`}
                            </h4>
                            <button
                                type="button"
                                onClick={() => setEditingDemotionIdx(null)}
                                className="text-fg-subtle hover:text-fg-secondary p-1"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                    Max Ratio for Demotion
                                </label>
                                <input
                                    type="text"
                                    value={activeGroupForDemotion.demotion.max_ratio}
                                    onChange={(e) =>
                                        handleUpdateDemotion(editingDemotionIdx, {
                                            max_ratio: e.target.value,
                                        })
                                    }
                                    placeholder="e.g. 1.0 (demoted if ratio drops below/to 1.0)"
                                    className={`${inputClass("md")} w-full font-mono`}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                    Minimum Required Upload
                                </label>
                                <input
                                    type="text"
                                    value={activeGroupForDemotion.demotion.upload}
                                    onChange={(e) =>
                                        handleUpdateDemotion(editingDemotionIdx, {
                                            upload: e.target.value,
                                        })
                                    }
                                    placeholder="e.g. 10GiB"
                                    className={`${inputClass("md")} w-full font-mono`}
                                />
                            </div>

                            {Object.keys(activeGroupForDemotion.extraDemotion ?? {}).length > 0 && (
                                <p className="text-xs text-fg-muted">
                                    This group has other demotion rules that can only be edited in the YAML view.
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-end pt-3 border-t border-line-subtle">
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => setEditingDemotionIdx(null)}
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
