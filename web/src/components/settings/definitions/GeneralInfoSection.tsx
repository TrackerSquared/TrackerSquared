import React from "react";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import type { StandardMetricKey, MetricKey } from "../../../types/tracker";
import { METRIC_REGISTRY } from "../../../utils/metricRegistry";
import type { StepFormState } from "./definitionTypes";

const AVAILABLE_METRICS: StandardMetricKey[] = [
    "upload",
    "download",
    "bonus_points",
    "seeding",
    "seedsize",
    "uploads",
    "snatched",
    "tokens",
    "required_ratio",
    "average_seedtime",
];

const REQUIRED_METRICS: StandardMetricKey[] = ["upload", "download"];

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
    formMetrics: StandardMetricKey[];
    setFormMetrics: React.Dispatch<React.SetStateAction<StandardMetricKey[]>>;
    selectedDefSlug: string | null;
    iconKey: number;
    uploadingIcon: boolean;
    iconError: string | null;
    iconSuccess: string | null;
    stagedIconPreview: string | null;
    stagedIconFile: File | null;
    handleIconFileChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
    handleDeleteIcon: () => Promise<void>;
    steps: StepFormState[];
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
    formMetrics,
    setFormMetrics,
    selectedDefSlug,
    iconKey,
    uploadingIcon,
    iconError,
    iconSuccess,
    stagedIconPreview,
    stagedIconFile,
    handleIconFileChange,
    handleDeleteIcon,
    steps,
}: GeneralInfoSectionProps) {
    const toggleMetric = (key: StandardMetricKey) => {
        if (REQUIRED_METRICS.includes(key)) return;
        setFormMetrics((prev) =>
            prev.includes(key) ? prev.filter((m) => m !== key) : [...prev, key]
        );
    };

    const handleSelectAllMetrics = () => {
        setFormMetrics([...AVAILABLE_METRICS]);
    };

    const handleResetToRequiredMetrics = () => {
        setFormMetrics([...REQUIRED_METRICS]);
    };

    const handleInferMetricsFromSteps = () => {
        const inferred = new Set<StandardMetricKey>([...REQUIRED_METRICS]);
        steps.forEach((s) => {
            const resp = s.response;
            if (resp.uploaded?.path || resp.downloaded?.path) {
                inferred.add("upload");
                inferred.add("download");
            }
            if (resp.bonus_points?.path) inferred.add("bonus_points");
            if (resp.seeding?.path) inferred.add("seeding");
            if (resp.seedsize?.path) inferred.add("seedsize");
            if (resp.uploads?.path) inferred.add("uploads");
            if (resp.snatched?.path) inferred.add("snatched");
            if (resp.tokens?.path) inferred.add("tokens");
            if (resp.required_ratio?.path) inferred.add("required_ratio");
            if (resp.average_seedtime?.path) inferred.add("average_seedtime");
        });
        setFormMetrics(Array.from(inferred));
    };

    return (
        <div className="space-y-6">
            {/* Top Row: slug, display name and abbreviation */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Slug <span className="text-rose-500">*</span>
                    </label>
                    <input
                        type="text"
                        value={formSlug}
                        disabled={!isCreatingNew}
                        onChange={(e) => setFormSlug(e.target.value)}
                        placeholder="e.g. hd-torrents"
                        aria-describedby="definition-slug-help"
                        className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-400 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                    <p id="definition-slug-help" className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                        {isCreatingNew
                            ? "Lowercase letters, numbers, - and _. Used in URLs; can't be changed later."
                            : "Used in URLs; can't be changed."}
                    </p>
                </div>

                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Tracker Display Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="e.g. Anthelion, MyAnonamouse"
                        className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                </div>

                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Abbreviation
                    </label>
                    <input
                        type="text"
                        value={formAbbr}
                        onChange={(e) => setFormAbbr(e.target.value)}
                        placeholder="e.g. HDT"
                        className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                    <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">Short label shown on badges. Doesn't need to be unique.</p>
                </div>
            </div>

            {/* Tracker Favicon / Icon */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                        {stagedIconPreview ? (
                            <div className="w-11 h-11 rounded-xl bg-white dark:bg-slate-800 shadow-2xs flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-inset ring-black/10 dark:ring-white/10">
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
                            <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">Tracker Favicon</h5>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50">
                            <input
                                type="file"
                                accept=".png,.ico,.svg,.webp,.jpg,.jpeg,image/png,image/x-icon,image/svg+xml,image/webp,image/jpeg"
                                onChange={handleIconFileChange}
                                disabled={uploadingIcon}
                                className="hidden"
                            />
                            {uploadingIcon ? (
                                <svg className="w-3.5 h-3.5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                            ) : (
                                <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
                                </svg>
                            )}
                            <span>{uploadingIcon ? "Uploading..." : "Upload Icon"}</span>
                        </label>

                        {(selectedDefSlug || stagedIconFile) && (
                            <button
                                type="button"
                                onClick={handleDeleteIcon}
                                disabled={uploadingIcon}
                                title="Remove icon"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-200 dark:hover:border-rose-800 text-slate-600 dark:text-slate-400 font-semibold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                </svg>
                                <span>Remove</span>
                            </button>
                        )}
                    </div>
                </div>

                {iconError && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1.5 mt-1 font-medium">
                        <span>⚠</span>
                        <span>{iconError}</span>
                    </div>
                )}
                {iconSuccess && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 mt-1 font-medium">
                        <span>✓</span>
                        <span>{iconSuccess}</span>
                    </div>
                )}
            </div>

            {/* Default URLs list */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Default Allowed URLs</label>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFormUrls([...formUrls, ""])}
                        className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs font-semibold cursor-pointer"
                    >
                        + Add URL
                    </button>
                </div>
                {formUrls.length === 0 ? (
                    <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                        No URLs configured. Click <span className="font-semibold text-blue-600 dark:text-blue-400">+ Add URL</span> to add one.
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
                                    className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        const copy = formUrls.filter((_, i) => i !== idx);
                                        setFormUrls(copy.length > 0 ? copy : [""]);
                                    }}
                                    className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                                    title="Remove URL"
                                >
                                    ✕
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Supported Metrics Section */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                            Supported Metrics
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60">
                            {formMetrics.length} of {AVAILABLE_METRICS.length} Enabled
                        </span>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 text-xs">
                        {steps.length > 0 && (
                            <button
                                type="button"
                                onClick={handleInferMetricsFromSteps}
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-medium px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Automatically detect metrics from mapped response fields in pipeline steps"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
                                </svg>
                                Infer from Steps
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleSelectAllMetrics}
                            className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-semibold px-2 py-1 transition-colors cursor-pointer"
                        >
                            Select All
                        </button>
                        <span className="text-slate-300 dark:text-slate-600">|</span>
                        <button
                            type="button"
                            onClick={handleResetToRequiredMetrics}
                            className="text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 font-medium px-2 py-1 transition-colors cursor-pointer"
                            title="Reset to only required metrics (Upload & Download)"
                        >
                            Reset
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    {AVAILABLE_METRICS.map((metricKey) => {
                        const config = METRIC_REGISTRY[metricKey as MetricKey];
                        const isSelected = formMetrics.includes(metricKey);
                        const isRequired = REQUIRED_METRICS.includes(metricKey);

                        return (
                            <button
                                key={metricKey}
                                type="button"
                                disabled={isRequired}
                                onClick={() => toggleMetric(metricKey)}
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all select-none ${
                                    isRequired
                                        ? "border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/40 cursor-default"
                                        : isSelected
                                        ? "border-blue-400 dark:border-blue-700 bg-blue-50/20 dark:bg-blue-950/30 shadow-2xs ring-1 ring-blue-400/30 cursor-pointer"
                                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/50 dark:hover:bg-slate-700/60 cursor-pointer"
                                }`}
                            >
                                <div className="shrink-0">
                                    <div
                                        className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${
                                            isRequired || isSelected
                                                ? "bg-blue-600 text-white"
                                                : "border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                                        }`}
                                    >
                                        {(isSelected || isRequired) && (
                                            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth="3.5" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                        )}
                                    </div>
                                </div>
                                <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                        {config?.label || metricKey}
                                    </span>
                                    {isRequired ? (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 shrink-0">
                                            Required
                                        </span>
                                    ) : (
                                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                                            {metricKey}
                                        </span>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
