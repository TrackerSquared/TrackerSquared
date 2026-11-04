import { useState } from "react";
import type { UserGroupFormState, UnlockFormItem } from "./definitionTypes";
import { UNLOCK_PRESETS } from "./definitionTypes";
import { CustomSelect } from "../../common/CustomSelect";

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
                <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Rank Progression Ladder
                </h5>
                <button
                    type="button"
                    onClick={handleAddGroup}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    Add User Group
                </button>
            </div>

            {groups.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">No User Groups Configured</p>
                    <div className="pt-1">
                        <button
                            type="button"
                            onClick={handleAddGroup}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            + Add First Rank
                        </button>
                    </div>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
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
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                            {groups.map((group, idx) => {
                                const unlockCount = (group.unlocks || []).length;
                                const hasDemotion = Boolean(
                                    group.demotion.max_ratio.trim() ||
                                    group.demotion.ratio.trim() ||
                                    group.demotion.upload.trim()
                                );

                                return (
                                    <tr
                                        key={group.id}
                                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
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
                                                className="w-12 px-1.5 py-1 text-center font-mono font-bold text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Rank Name */}
                                        <td className="py-2 px-3">
                                            <input
                                                type="text"
                                                value={group.name}
                                                onChange={(e) => handleUpdateGroup(idx, { name: e.target.value })}
                                                className="w-full px-2.5 py-1 text-xs font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
                                            />
                                        </td>

                                        {/* Track */}
                                        <td className="py-2 px-2">
                                            <input
                                                type="text"
                                                value={group.track}
                                                onChange={(e) => handleUpdateGroup(idx, { track: e.target.value })}
                                                className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-blue-600 outline-none"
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
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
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
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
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
                                                className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 outline-none"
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
                                                    title={`${unlockCount} Perks`}
                                                >
                                                    {unlockCount} Perks
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingUnlocksIdx(idx)}
                                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Perks"
                                                >
                                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                                    </svg>
                                                </button>
                                            )}
                                        </td>

                                        {/* Demotion Badge Button */}
                                        <td className="py-2 px-2 text-center">
                                            {hasDemotion ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingDemotionIdx(idx)}
                                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/60"
                                                    title="Demotion Active"
                                                >
                                                    Demotion Active
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingDemotionIdx(idx)}
                                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                                                    title="Add Demotion"
                                                >
                                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                                    </svg>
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
                                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-20 cursor-pointer"
                                                    title="Move up"
                                                >
                                                    ▲
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === groups.length - 1}
                                                    onClick={() => handleMoveGroup(idx, "down")}
                                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-20 cursor-pointer"
                                                    title="Move down"
                                                >
                                                    ▼
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteGroup(idx)}
                                                    className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-lg w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                Privileges & Perks: {activeGroupForUnlocks.name || `Tier ${activeGroupForUnlocks.tier}`}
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
                            {(activeGroupForUnlocks.unlocks || []).length === 0 ? (
                                <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                                    No privileges configured for this rank yet.
                                </div>
                            ) : (
                                (activeGroupForUnlocks.unlocks || []).map((unlock) => (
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
                                                    placeholder="e.g. 2"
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
                                + Add Perk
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

            {/* DEMOTION CRITERIA MODAL */}
            {activeGroupForDemotion && editingDemotionIdx !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-md w-full p-5 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                Demotion Rules: {activeGroupForDemotion.name || `Tier ${activeGroupForDemotion.tier}`}
                            </h4>
                            <button
                                type="button"
                                onClick={() => setEditingDemotionIdx(null)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                            <button
                                type="button"
                                onClick={() => setEditingDemotionIdx(null)}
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
