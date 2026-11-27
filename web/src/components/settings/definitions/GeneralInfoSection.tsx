import React from "react";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { Button } from "../../ui/Button";
import { SpinnerIcon, TrashIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

interface GeneralInfoSectionProps {
    formSlug: string;
    setFormSlug: (slug: string) => void;
    formAbbr: string;
    setFormAbbr: (abbr: string) => void;
    isCreatingNew: boolean;
    formName: string;
    setFormName: (name: string) => void;
    formUrls: string[];
    setFormUrls: (urls: string[]) => void;
    selectedDefSlug: string | null;
    iconKey: number;
    uploadingIcon: boolean;
    iconError: string | null;
    iconSuccess: string | null;
    stagedIconPreview: string | null;
    stagedIconFile: File | null;
    handleIconFileChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
    handleDeleteIcon: () => Promise<void>;
}

export function GeneralInfoSection({
    formSlug,
    setFormSlug,
    formAbbr,
    setFormAbbr,
    isCreatingNew,
    formName,
    setFormName,
    formUrls,
    setFormUrls,
    selectedDefSlug,
    iconKey,
    uploadingIcon,
    iconError,
    iconSuccess,
    stagedIconPreview,
    stagedIconFile,
    handleIconFileChange,
    handleDeleteIcon,
}: GeneralInfoSectionProps) {
    return (
        <div className="space-y-6">
            {/* Top Row: slug, display name and abbreviation */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                    <label className="block text-xs font-semibold text-fg-secondary mb-1">
                        Slug <span className="text-danger-fg">*</span>
                    </label>
                    <input
                        type="text"
                        value={formSlug}
                        disabled={!isCreatingNew}
                        onChange={(e) => setFormSlug(e.target.value)}
                        placeholder="e.g. hd-torrents"
                        aria-describedby="definition-slug-help"
                        className={`${inputClass("md")} w-full font-mono`}
                    />
                    <p id="definition-slug-help" className="mt-1 text-3xs text-fg-subtle">
                        {isCreatingNew
                            ? "Lowercase letters, numbers, - and _. Used in URLs; can't be changed later."
                            : "Used in URLs; can't be changed."}
                    </p>
                </div>

                <div>
                    <label className="block text-xs font-semibold text-fg-secondary mb-1">
                        Tracker Display Name <span className="text-danger-fg">*</span>
                    </label>
                    <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="e.g. Anthelion, MyAnonamouse"
                        className={`${inputClass("md")} w-full`}
                    />
                </div>

                <div>
                    <label className="block text-xs font-semibold text-fg-secondary mb-1">
                        Abbreviation
                    </label>
                    <input
                        type="text"
                        value={formAbbr}
                        onChange={(e) => setFormAbbr(e.target.value)}
                        placeholder="e.g. HDT"
                        className={`${inputClass("md")} w-full font-mono`}
                    />
                    <p className="mt-1 text-3xs text-fg-subtle">Short label shown on badges. Doesn't need to be unique.</p>
                </div>
            </div>

            {/* Tracker Favicon / Icon */}
            <div className="p-4 rounded-xl bg-well border border-line space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                        {stagedIconPreview ? (
                            <div className="w-11 h-11 rounded-xl bg-raised shadow-2xs flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-inset ring-fg/10">
                                <img src={stagedIconPreview} alt="Staged Icon" className="w-full h-full object-cover select-none block" />
                            </div>
                        ) : (
                            <TrackerAvatar
                                slug={selectedDefSlug || undefined}
                                label={formAbbr || undefined}
                                name={formName}
                                size="md"
                                variant="blue"
                                iconKey={iconKey}
                            />
                        )}
                        <div>
                            <h5 className="text-xs font-bold text-fg">Tracker Favicon</h5>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-raised hover:bg-muted text-fg-secondary font-semibold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50">
                            <input
                                type="file"
                                accept=".png,.ico,.svg,.webp,.jpg,.jpeg,image/png,image/x-icon,image/svg+xml,image/webp,image/jpeg"
                                onChange={handleIconFileChange}
                                disabled={uploadingIcon}
                                className="hidden"
                            />
                            {uploadingIcon ? (
                                <SpinnerIcon className="w-3.5 h-3.5 text-accent-fg" />
                            ) : (
                                <svg className="w-3.5 h-3.5 text-fg-muted" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
                                </svg>
                            )}
                            <span>{uploadingIcon ? "Uploading..." : "Upload Icon"}</span>
                        </label>

                        {(selectedDefSlug || stagedIconFile) && (
                            <Button
                                size="sm"
                                icon={<TrashIcon />}
                                onClick={handleDeleteIcon}
                                disabled={uploadingIcon}
                                title="Remove icon"
                            >
                                Remove
                            </Button>
                        )}
                    </div>
                </div>

                {iconError && (
                    <div className="text-2xs text-danger-fg flex items-center gap-1.5 mt-1 font-medium">
                        <span>⚠</span>
                        <span>{iconError}</span>
                    </div>
                )}
                {iconSuccess && (
                    <div className="text-2xs text-success-fg flex items-center gap-1.5 mt-1 font-medium">
                        <span>✓</span>
                        <span>{iconSuccess}</span>
                    </div>
                )}
            </div>

            {/* Default URLs list */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <div>
                        <label className="text-xs font-semibold text-fg-secondary">Default Allowed URLs</label>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFormUrls([...formUrls, ""])}
                        className="text-accent-fg hover:text-accent-strong text-xs font-semibold cursor-pointer"
                    >
                        + Add URL
                    </button>
                </div>
                {formUrls.length === 0 ? (
                    <div className="p-3 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                        No URLs configured. Click <span className="font-semibold text-accent-fg">+ Add URL</span> to add one.
                    </div>
                ) : (
                    <div className="space-y-2">
                        {formUrls.map((url, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                                <input
                                    type="text"
                                    value={url}
                                    onChange={(e) => {
                                        const copy = [...formUrls];
                                        copy[idx] = e.target.value;
                                        setFormUrls(copy);
                                    }}
                                    placeholder="https://tracker.example.com"
                                    className={`${inputClass("sm")} flex-1 font-mono`}
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        const copy = formUrls.filter((_, i) => i !== idx);
                                        setFormUrls(copy.length > 0 ? copy : [""]);
                                    }}
                                    className="text-fg-subtle hover:text-danger-fg p-1 cursor-pointer"
                                    title="Remove URL"
                                >
                                    ✕
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
