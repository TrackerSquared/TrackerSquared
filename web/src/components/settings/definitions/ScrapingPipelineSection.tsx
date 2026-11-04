import {
    type StepFormState,
    type CustomMetricFormItem,
    RESPONSE_FIELDS,
} from "./definitionTypes";
import type { FieldExtractor } from "../../../types/tracker";
import { CustomSelect } from "../../common/CustomSelect";

const METHOD_OPTIONS = [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
];

const EXTRACTOR_TYPES = [
    { value: "bytes", label: "bytes" },
    { value: "formatted_bytes", label: "formatted_bytes" },
    { value: "float", label: "float" },
    { value: "int", label: "int" },
    { value: "string", label: "string" },
    { value: "boolean", label: "boolean" },
    { value: "duration", label: "duration" },
];

const CUSTOM_METRIC_TYPES = [
    { value: "int", label: "int" },
    { value: "float", label: "float" },
    { value: "bytes", label: "bytes" },
    { value: "boolean", label: "boolean" },
    { value: "duration", label: "duration" },
    { value: "string", label: "string" },
];

interface ScrapingPipelineSectionProps {
    steps: StepFormState[];
    setSteps: React.Dispatch<React.SetStateAction<StepFormState[]>>;
    activeStepIndex: number;
    setActiveStepIndex: (idx: number) => void;
    handleAddStep: () => void;
    handleDeleteStep: (idx: number) => void;
    updateCurrentStep: (patch: Partial<StepFormState>) => void;
    updateStepResponseField: (fieldKey: keyof Omit<StepFormState["response"], "custom">, patch: Partial<FieldExtractor>) => void;
}

export function ScrapingPipelineSection({
    steps,
    setSteps,
    activeStepIndex,
    setActiveStepIndex,
    handleAddStep,
    handleDeleteStep,
    updateCurrentStep,
    updateStepResponseField,
}: ScrapingPipelineSectionProps) {
    const currentStep = steps[activeStepIndex] || steps[0];

    const handleAddCustomMetric = () => {
        const newMetric: CustomMetricFormItem = {
            id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            key: "",
            type: "int",
            path: "",
        };
        updateCurrentStep({
            response: {
                ...currentStep.response,
                custom: [...(currentStep.response.custom || []), newMetric],
            },
        });
    };

    const handleUpdateCustomMetric = (id: string, patch: Partial<CustomMetricFormItem>) => {
        if (!currentStep) return;
        const updated = (currentStep.response.custom || []).map((c) =>
            c.id === id ? { ...c, ...patch } : c
        );
        updateCurrentStep({
            response: {
                ...currentStep.response,
                custom: updated,
            },
        });
    };

    const handleDeleteCustomMetric = (id: string) => {
        if (!currentStep) return;
        const filtered = (currentStep.response.custom || []).filter((c) => c.id !== id);
        updateCurrentStep({
            response: {
                ...currentStep.response,
                custom: filtered,
            },
        });
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            steps.length === 0
                                ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}>
                            {steps.length === 0 ? "Manual (0 Steps)" : `${steps.length} ${steps.length === 1 ? "Step" : "Steps"}`}
                        </span>
                    </div>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                    {steps.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setSteps([]);
                                setActiveStepIndex(0);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300 dark:hover:border-rose-800 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                            title="Remove all scraping steps for a manual sync definition"
                        >
                            Clear Steps (Manual)
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleAddStep}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-blue-300 dark:border-blue-700/80 bg-blue-50/50 dark:bg-blue-950/40 hover:bg-blue-50 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        Add Step
                    </button>
                </div>
            </div>

            {steps.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 text-center space-y-3">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">No Pipeline Steps (Manual Sync)</p>
                    <div>
                        <button
                            type="button"
                            onClick={handleAddStep}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                            </svg>
                            Add Scraping Step
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    {/* Step Selector Tabs */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {steps.map((step, idx) => {
                            const isActive = idx === activeStepIndex;
                            return (
                                <button
                                    key={step.id || idx}
                                    type="button"
                                    onClick={() => setActiveStepIndex(idx)}
                                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer whitespace-nowrap ${
                                        isActive
                                            ? "bg-blue-600 text-white font-semibold shadow-xs"
                                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 font-medium"
                                    }`}
                                >
                                    <span
                                        className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                            isActive ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                                        }`}
                                    >
                                        {idx + 1}
                                    </span>
                                    <span>{step.name || `Step ${idx + 1}`}</span>
                                    {steps.length > 1 && (
                                        <span
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteStep(idx);
                                            }}
                                            className={`p-0.5 rounded hover:bg-black/10 transition-colors ${
                                                isActive ? "text-white/80 hover:text-white" : "text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                                            }`}
                                            title="Delete step"
                                        >
                                            ✕
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Step Content */}
                    {currentStep && (
                        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/80 space-y-6">
                            {/* Step Identification */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                                <div className="flex-1 max-w-sm">
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Step Identifier <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={currentStep.name}
                                        onChange={(e) => updateCurrentStep({ name: e.target.value })}
                                        placeholder="e.g. index, user_stats, or default"
                                        className="w-full px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                    />
                                </div>
                                {steps.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => handleDeleteStep(activeStepIndex)}
                                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300 dark:hover:border-rose-800 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer self-start sm:self-auto"
                                        title="Delete step"
                                    >
                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                        </svg>
                                    </button>
                                )}
                            </div>

                            {/* Step Request */}
                            <div className="space-y-4">
                                <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                    Request Details
                                </h5>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                                    <div className="sm:col-span-3">
                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                            Endpoint Path <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={currentStep.reqPath}
                                            onChange={(e) => updateCurrentStep({ reqPath: e.target.value })}
                                            placeholder="e.g. /ajax.php?action=index or /api/user"
                                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">HTTP Method</label>
                                        <CustomSelect
                                            value={currentStep.reqMethod}
                                            onChange={(val) => updateCurrentStep({ reqMethod: val })}
                                            options={METHOD_OPTIONS}
                                            className="w-full"
                                        />
                                    </div>
                                </div>

                                {/* Headers */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Request Headers</label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                updateCurrentStep({
                                                    reqHeaders: [...(currentStep.reqHeaders || []), { key: "", value: "" }],
                                                })
                                            }
                                            className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs font-semibold cursor-pointer"
                                        >
                                            + Add Header
                                        </button>
                                    </div>
                                    {(currentStep.reqHeaders || []).map((h, idx) => (
                                        <div key={idx} className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                value={h.key}
                                                onChange={(e) => {
                                                    const copy = [...(currentStep.reqHeaders || [])];
                                                    copy[idx] = { ...copy[idx], key: e.target.value };
                                                    updateCurrentStep({ reqHeaders: copy });
                                                }}
                                                placeholder="Header (e.g. Authorization)"
                                                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                            />
                                            <input
                                                type="text"
                                                value={h.value}
                                                onChange={(e) => {
                                                    const copy = [...(currentStep.reqHeaders || [])];
                                                    copy[idx] = { ...copy[idx], value: e.target.value };
                                                    updateCurrentStep({ reqHeaders: copy });
                                                }}
                                                placeholder="Value (e.g. Bearer {{ .APIKey }})"
                                                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentStep({
                                                        reqHeaders: (currentStep.reqHeaders || []).filter((_, i) => i !== idx),
                                                    })
                                                }
                                                className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                                                title="Remove header"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>

                                {/* Query Parameters */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Query Parameters</label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                updateCurrentStep({
                                                    reqQueryParams: [...(currentStep.reqQueryParams || []), { key: "", value: "" }],
                                                })
                                            }
                                            className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs font-semibold cursor-pointer"
                                        >
                                            + Add Parameter
                                        </button>
                                    </div>
                                    {(currentStep.reqQueryParams || []).map((q, idx) => (
                                        <div key={idx} className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                value={q.key}
                                                onChange={(e) => {
                                                    const copy = [...(currentStep.reqQueryParams || [])];
                                                    copy[idx] = { ...copy[idx], key: e.target.value };
                                                    updateCurrentStep({ reqQueryParams: copy });
                                                }}
                                                placeholder="Param Key (e.g. action, id)"
                                                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                            />
                                            <input
                                                type="text"
                                                value={q.value}
                                                onChange={(e) => {
                                                    const copy = [...(currentStep.reqQueryParams || [])];
                                                    copy[idx] = { ...copy[idx], value: e.target.value };
                                                    updateCurrentStep({ reqQueryParams: copy });
                                                }}
                                                placeholder="Value (e.g. user, {{ .Vars.userId }})"
                                                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentStep({
                                                        reqQueryParams: (currentStep.reqQueryParams || []).filter((_, i) => i !== idx),
                                                    })
                                                }
                                                className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                                                title="Remove param"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Chained Step Exports */}
                            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                        Exported Variables (Chained Steps)
                                    </h5>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updateCurrentStep({
                                                exports: [...(currentStep.exports || []), { key: "", value: "" }],
                                            })
                                        }
                                        className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs font-semibold cursor-pointer shrink-0"
                                    >
                                        + Add Export
                                    </button>
                                </div>

                                {(currentStep.exports || []).length === 0 ? (
                                    <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                                        No variables exported from this step.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {(currentStep.exports || []).map((exp, idx) => (
                                            <div key={idx} className="flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={exp.key}
                                                    onChange={(e) => {
                                                        const copy = [...(currentStep.exports || [])];
                                                        copy[idx] = { ...copy[idx], key: e.target.value };
                                                        updateCurrentStep({ exports: copy });
                                                    }}
                                                    placeholder="Variable Name (e.g. userId)"
                                                    className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                                />
                                                <span className="text-xs text-slate-400 dark:text-slate-500">=</span>
                                                <input
                                                    type="text"
                                                    value={exp.value}
                                                    onChange={(e) => {
                                                        const copy = [...(currentStep.exports || [])];
                                                        copy[idx] = { ...copy[idx], value: e.target.value };
                                                        updateCurrentStep({ exports: copy });
                                                    }}
                                                    placeholder="JSON Path (e.g. response.id)"
                                                    className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateCurrentStep({
                                                            exports: (currentStep.exports || []).filter((_, i) => i !== idx),
                                                        })
                                                    }
                                                    className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                                                    title="Remove export"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Step Response Extractor Section */}
                            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                                <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                    Standard Field Extractors for '{currentStep.name}'
                                </h5>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    {RESPONSE_FIELDS.map((field) => {
                                        const fieldState = currentStep.response[field.key] || { path: "", type: field.defaultType };
                                        const isConfigured = Boolean(fieldState.path && String(fieldState.path).trim());
                                        return (
                                            <div
                                                key={field.key}
                                                className={`p-3 rounded-xl border transition-all ${
                                                    isConfigured
                                                        ? "border-blue-200 dark:border-blue-800/80 bg-white dark:bg-slate-900 shadow-xs ring-1 ring-blue-50 dark:ring-blue-900/30"
                                                        : "border-slate-200/80 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80"
                                                } space-y-2`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{field.label}</span>
                                                    {isConfigured && (
                                                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
                                                            Mapped
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={String(fieldState.path || "")}
                                                        onChange={(e) => updateStepResponseField(field.key, { path: e.target.value })}
                                                        placeholder="JSON path (e.g. response.userstats.uploaded)"
                                                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                                    />
                                                    <CustomSelect
                                                        value={fieldState.type || field.defaultType}
                                                        onChange={(val) => updateStepResponseField(field.key, { type: val })}
                                                        options={EXTRACTOR_TYPES}
                                                        className="w-36 shrink-0"
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Custom Metrics Extractions Builder */}
                            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                            Custom Metrics Extractions
                                        </h5>
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800/60">
                                            {(currentStep.response.custom || []).length} Custom Fields
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleAddCustomMetric}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800/80 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                        </svg>
                                        Add Custom Metric
                                    </button>
                                </div>

                                {(currentStep.response.custom || []).length === 0 ? (
                                    <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400 dark:text-slate-500">
                                        No custom metrics defined for this step. Click <span className="font-semibold text-purple-600 dark:text-purple-400">+ Add Custom Metric</span> to configure one.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-3 py-1">
                                            <div className="sm:col-span-4">Metric Key (Identifier)</div>
                                            <div className="sm:col-span-3">Data Type</div>
                                            <div className="sm:col-span-4">JSON Path</div>
                                            <div className="sm:col-span-1 text-right">Action</div>
                                        </div>

                                        {(currentStep.response.custom || []).map((cm) => (
                                            <div
                                                key={cm.id}
                                                className="p-3 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                                            >
                                                <div className="sm:col-span-4">
                                                    <input
                                                        type="text"
                                                        value={cm.key}
                                                        onChange={(e) => handleUpdateCustomMetric(cm.id, { key: e.target.value })}
                                                        placeholder="e.g. hnr_count"
                                                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                                    />
                                                </div>
                                                <div className="sm:col-span-3">
                                                    <CustomSelect
                                                        value={cm.type}
                                                        onChange={(val) => handleUpdateCustomMetric(cm.id, { type: val as CustomMetricFormItem["type"] })}
                                                        options={CUSTOM_METRIC_TYPES}
                                                        className="w-full"
                                                    />
                                                </div>
                                                <div className="sm:col-span-4">
                                                    <input
                                                        type="text"
                                                        value={cm.path}
                                                        onChange={(e) => handleUpdateCustomMetric(cm.id, { path: e.target.value })}
                                                        placeholder="e.g. response.hnr_count"
                                                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                                    />
                                                </div>
                                                <div className="sm:col-span-1 flex justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteCustomMetric(cm.id)}
                                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                                        title="Delete custom metric"
                                                    >
                                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
