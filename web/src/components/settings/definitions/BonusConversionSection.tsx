import { useState } from "react";
import type { BonusConversionFormState, BonusTierFormItem } from "./definitionTypes";
import { Button } from "../../ui/Button";
import { PlusIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line-subtle">
                <div className="flex items-center p-1 rounded-xl bg-muted border border-line-strong text-xs font-semibold">
                    <button
                        type="button"
                        onClick={() => setActiveTab("upload")}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                            activeTab === "upload"
                                ? "bg-surface text-fg shadow-xs"
                                : "text-fg-muted hover:text-fg"
                        }`}
                    >
                        <span>Upload Store</span>
                        {bonusConversion.upload.enabled && (
                            <span className="w-1.5 h-1.5 rounded-full bg-success" />
                        )}
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-track text-fg-secondary">
                            {uploadCount}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab("tokens")}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                            activeTab === "tokens"
                                ? "bg-surface text-fg shadow-xs"
                                : "text-fg-muted hover:text-fg"
                        }`}
                    >
                        <span>Tokens Store</span>
                        {bonusConversion.tokens.enabled && (
                            <span className="w-1.5 h-1.5 rounded-full bg-success" />
                        )}
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-track text-fg-secondary">
                            {tokensCount}
                        </span>
                    </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-fg-secondary cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={currentTarget.enabled}
                        onChange={(e) => handleToggleEnabled(e.target.checked)}
                        className="rounded border-line-emphasis accent-accent focus:ring-focus"
                    />
                    <span>Enable {activeTab === "upload" ? "Upload Store" : "Token Store"}</span>
                </label>
            </div>

            {!currentTarget.enabled ? (
                <div className="p-8 rounded-2xl border border-dashed border-line bg-well text-center space-y-2">
                    <p className="text-xs font-bold text-fg">
                        {activeTab === "upload" ? "Upload Conversion Store Disabled" : "Tokens Conversion Store Disabled"}
                    </p>
                    <div className="pt-1">
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleToggleEnabled(true)}
                        >
                            Enable Store
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    {/* Store Note */}
                    <div>
                        <label className="block text-xs font-semibold text-fg-secondary mb-1">
                            Store Note / Description
                        </label>
                        <input
                            type="text"
                            value={currentTarget.note}
                            onChange={(e) => handleUpdateNote(e.target.value)}
                            placeholder="e.g. Includes 10% VIP discount, 5 purchases/day limit"
                            className={`${inputClass("md")} w-full`}
                        />
                    </div>

                    {/* Tiers Table */}
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                                Exchange Tiers
                            </h5>
                            <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto">
                                <span className="text-[11px] text-fg-subtle mr-1">Presets:</span>
                                {activeTab === "upload" ? (
                                    <>
                                        {["1GiB", "10GiB", "25GiB", "50GiB", "100GiB", "1TiB"].map((p) => (
                                            <button
                                                key={p}
                                                type="button"
                                                onClick={() => handleAddTier(p)}
                                                className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-muted text-fg-secondary border border-line-strong hover:bg-accent-soft hover:text-accent-fg hover:border-accent-line transition-colors cursor-pointer"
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
                                                className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-muted text-fg-secondary border border-line-strong hover:bg-accent-soft hover:text-accent-fg hover:border-accent-line transition-colors cursor-pointer"
                                            >
                                                +{p} tokens
                                            </button>
                                        ))}
                                    </>
                                )}
                                <Button
                                    size="sm"
                                    icon={<PlusIcon />}
                                    className="ml-1"
                                    onClick={() => handleAddTier()}
                                >
                                    Add Tier
                                </Button>
                            </div>
                        </div>

                        {currentTarget.tiers.length === 0 ? (
                            <div className="p-6 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                                No exchange tiers defined yet. Click <span className="font-semibold text-accent-fg">+ Add Tier</span> or use presets above.
                            </div>
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-line shadow-2xs">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-well border-b border-line-strong text-fg-secondary font-semibold text-[11px]">
                                            <th className="py-2.5 px-3 w-16 text-center">#</th>
                                            <th className="py-2.5 px-3 min-w-[150px]">Points Cost</th>
                                            <th className="py-2.5 px-3 min-w-[150px]">
                                                {activeTab === "upload" ? "Upload Reward (e.g. 25GiB)" : "Tokens Granted"}
                                            </th>
                                            <th className="py-2.5 px-3 w-16 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line-subtle bg-surface">
                                        {currentTarget.tiers.map((tier, idx) => (
                                            <tr key={tier.id} className="hover:bg-muted">
                                                <td className="py-2 px-3 text-center font-mono text-fg-subtle">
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
                                                        className={`${inputClass("sm")} w-full max-w-[200px] font-mono`}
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
                                                        className={`${inputClass("sm")} w-full max-w-[200px] font-mono`}
                                                    />
                                                </td>
                                                <td className="py-2 px-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteTier(tier.id)}
                                                        className="p-1 rounded text-fg-subtle hover:text-danger-fg cursor-pointer"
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
                    <div className="pt-4 border-t border-line-subtle space-y-3">
                        <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                            Purchase Eligibility & Limits
                        </h5>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                    Ratio Above
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.ratio_above}
                                    onChange={(e) => handleUpdateLimits("ratio_above", e.target.value)}
                                    placeholder="e.g. 1.0"
                                    className={`${inputClass("sm")} w-full font-mono`}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                    Upload Above
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.upload_above}
                                    onChange={(e) => handleUpdateLimits("upload_above", e.target.value)}
                                    placeholder="e.g. 50GiB"
                                    className={`${inputClass("sm")} w-full font-mono`}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                    Max Buffer Cap
                                </label>
                                <input
                                    type="text"
                                    value={currentTarget.limits.max_buffer}
                                    onChange={(e) => handleUpdateLimits("max_buffer", e.target.value)}
                                    placeholder="e.g. 1TiB"
                                    className={`${inputClass("sm")} w-full font-mono`}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
