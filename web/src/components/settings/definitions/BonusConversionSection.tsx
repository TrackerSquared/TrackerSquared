import { useState } from "react";
import type { BonusConversionFormState, BonusTierFormItem } from "./definitionTypes";

interface BonusConversionSectionProps {
    bonusConversion: BonusConversionFormState;
    setBonusConversion: React.Dispatch<React.SetStateAction<BonusConversionFormState>>;
}

const generateTierId = () => `tier-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export function BonusConversionSection({
    bonusConversion,
    setBonusConversion,
}: BonusConversionSectionProps) {
    const [activeTab, setActiveTab] = useState<"upload" | "tokens">("upload");

    const currentTarget = activeTab === "upload" ? bonusConversion.upload : bonusConversion.tokens;

    const handleToggleEnabled = (enabled: boolean) => {
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                enabled,
            },
        }));
    };

    const handleUpdateNote = (note: string) => {
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                note,
            },
        }));
    };

    const handleUpdateLimits = (limitKey: "ratio_above" | "upload_above" | "max_buffer", value: string) => {
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                limits: {
                    ...prev[activeTab].limits,
                    [limitKey]: value,
                },
            },
        }));
    };

    const handleAddTier = (presetVal?: string) => {
        const defaultVal = presetVal ?? (activeTab === "upload" ? "1GiB" : "1");
        const newTier: BonusTierFormItem = {
            id: generateTierId(),
            points: 500,
            value: defaultVal,
        };
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                tiers: [...prev[activeTab].tiers, newTier],
            },
        }));
    };

    const handleUpdateTier = (id: string, patch: Partial<BonusTierFormItem>) => {
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                tiers: prev[activeTab].tiers.map((t) => (t.id === id ? { ...t, ...patch } : t)),
            },
        }));
    };

    const handleDeleteTier = (id: string) => {
        setBonusConversion((prev) => ({
            ...prev,
            [activeTab]: {
                ...prev[activeTab],
                tiers: prev[activeTab].tiers.filter((t) => t.id !== id),
            },
        }));
    };

    const uploadCount = bonusConversion.upload.tiers.length;
    const tokensCount = bonusConversion.tokens.tiers.length;

    return (
        <div className="space-y-6">
            {/* Header Tabs: Upload vs Tokens */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                    <button
                        type="button"
                        onClick={() => setActiveTab("upload")}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                            activeTab === "upload"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                    >
                        <span>Upload Store</span>
                        {bonusConversion.upload.enabled && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            {uploadCount}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab("tokens")}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                            activeTab === "tokens"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                    >
                        <span>Tokens Store</span>
                        {bonusConversion.tokens.enabled && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            {tokensCount}
                        </span>
                    </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={currentTarget.enabled}
                        onChange={(e) => handleToggleEnabled(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Enable {activeTab === "upload" ? "Upload Store" : "Token Store"}</span>
                </label>
            </div>

            {!currentTarget.enabled ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {activeTab === "upload" ? "Upload Conversion Store Disabled" : "Tokens Conversion Store Disabled"}
                    </p>
                    <div className="pt-1">
                        <button
                            type="button"
                            onClick={() => handleToggleEnabled(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Enable Store
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    {/* Store Note */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Store Note / Description
                        </label>
                        <input
                            type="text"
                            value={currentTarget.note}
                            onChange={(e) => handleUpdateNote(e.target.value)}
                            placeholder="e.g. Includes 10% VIP discount, 5 purchases/day limit"
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 placeholder:text-slate-400"
                        />
                    </div>

                    {/* Tiers Table */}
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                Exchange Tiers
                            </h5>
                            <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto">
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 mr-1">Presets:</span>
                                {activeTab === "upload" ? (
                                    <>
                                        {["1GiB", "10GiB", "25GiB", "50GiB", "100GiB", "1TiB"].map((p) => (
                                            <button
                                                key={p}
                                                type="button"
                                                onClick={() => handleAddTier(p)}
                                                className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 hover:border-blue-300 transition-colors cursor-pointer"
                                            >
                                                +{p}
                                            </button>
                                        ))}
                                    </>
                                ) : (
                                    <>
                                        {["1", "5", "10", "25"].map((p) => (
                                            <button
                                                key={p}
                                                type="button"
                                                onClick={() => handleAddTier(p)}
                                                className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 hover:border-blue-300 transition-colors cursor-pointer"
                                            >
                                                +{p} tokens
                                            </button>
                                        ))}
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleAddTier()}
                                    className="inline-flex items-center gap-1 ml-1 px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    + Add Tier
                                </button>
                            </div>
                        </div>

                        {currentTarget.tiers.length === 0 ? (
                            <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                                No exchange tiers defined yet. Click <span className="font-semibold text-blue-600 dark:text-blue-400">+ Add Tier</span> or use presets above.
                            </div>
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                                            <th className="py-2.5 px-3 w-16 text-center">#</th>
                                            <th className="py-2.5 px-3 min-w-[150px]">Points Cost</th>
                                            <th className="py-2.5 px-3 min-w-[150px]">
                                                {activeTab === "upload" ? "Upload Reward (e.g. 25GiB)" : "Tokens Granted"}
                                            </th>
                                            <th className="py-2.5 px-3 w-16 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                                        {currentTarget.tiers.map((tier, idx) => (
                                            <tr key={tier.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                                                <td className="py-2 px-3 text-center font-mono text-slate-400 dark:text-slate-500">
                                                    {idx + 1}
                                                </td>
                                                <td className="py-2 px-3">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={tier.points}
                                                        onChange={(e) =>
                                                            handleUpdateTier(tier.id, {
                                                                points: e.target.value ? parseInt(e.target.value, 10) : "",
                                                            })
                                                        }
                                                        placeholder="e.g. 500"
                                                        className="w-full max-w-[200px] px-2.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-600"
                                                    />
                                                </td>
                                                <td className="py-2 px-3">
                                                    <input
                                                        type={activeTab === "upload" ? "text" : "number"}
                                                        min={activeTab === "upload" ? undefined : 1}
                                                        value={tier.value}
                                                        onChange={(e) =>
                                                            handleUpdateTier(tier.id, {
                                                                value: e.target.value,
                                                            })
                                                        }
                                                        placeholder={activeTab === "upload" ? "e.g. 10GiB" : "e.g. 5"}
                                                        className="w-full max-w-[200px] px-2.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-600"
                                                    />
                                                </td>
                                                <td className="py-2 px-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteTier(tier.id)}
                                                        className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                                        title="Delete tier"
                                                    >
                                                        ✕
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Exchange Limits & Rules */}
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                        <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                            Purchase Eligibility & Limits
                        </h5>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Ratio Above
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.ratio_above}
                                    onChange={(e) => handleUpdateLimits("ratio_above", e.target.value)}
                                    placeholder="e.g. 1.0"
                                    className="w-full px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Upload Above
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.upload_above}
                                    onChange={(e) => handleUpdateLimits("upload_above", e.target.value)}
                                    placeholder="e.g. 50GiB"
                                    className="w-full px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                    Max Buffer Cap
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.max_buffer}
                                    onChange={(e) => handleUpdateLimits("max_buffer", e.target.value)}
                                    placeholder="e.g. 1TiB"
                                    className="w-full px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
