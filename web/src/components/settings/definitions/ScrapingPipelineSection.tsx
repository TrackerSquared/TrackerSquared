import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import {
    type StepFormState,
    type CustomMetricFormItem,
    RESPONSE_FIELDS,
} from "./definitionTypes";
import type { FieldExtractor } from "../../../types/tracker";
import { CustomSelect } from "../../common/CustomSelect";
import { Button, IconButton } from "../../ui/Button";
import { PlusIcon, TrashIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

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
                        <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>
                            {steps.length === 0 ? "Manual (no steps)" : `${steps.length} ${steps.length === 1 ? "step" : "steps"}`}
                        </span>
                    </div>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                    {steps.length > 0 && (
                        <Button
                            size="sm"
                            onClick={() => {
                                setSteps([]);
                                setActiveStepIndex(0);
                            }}
                            title="Remove all scraping steps for a manual sync definition"
                        >
                            Clear Steps (Manual)
                        </Button>
                    )}
                    <Button
                        size="sm"
                        icon={<PlusIcon />}
                        onClick={handleAddStep}
                    >
                        Add Step
                    </Button>
                </div>
            </div>

            {steps.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-line bg-well text-center space-y-3">
                    <p className="text-xs font-bold text-fg">No Pipeline Steps (Manual Sync)</p>
                    <div>
                        <Button
                            variant="primary"
                            size="sm"
                            icon={<PlusIcon />}
                            onClick={handleAddStep}
                        >
                            Add Scraping Step
                        </Button>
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
                                            ? "bg-accent text-on-solid font-semibold shadow-xs"
                                            : "bg-muted text-fg-muted hover:bg-track hover:text-fg border border-line-strong font-medium"
                                    }`}
                                >
                                    <span
                                        className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                            isActive ? "bg-on-solid/20 text-on-solid" : "bg-track text-fg-secondary"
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
                                            className={`p-0.5 rounded hover:bg-inverse/10 transition-colors ${
                                                isActive ? "text-on-solid/80 hover:text-on-solid" : "text-fg-subtle hover:text-danger-fg"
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
                        <div className="p-4 sm:p-5 rounded-2xl border border-line bg-well space-y-6">
                            {/* Step Identification */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                                <div className="flex-1 max-w-sm">
                                    <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                        Step Identifier <span className="text-danger-fg">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={currentStep.name}
                                        onChange={(e) => updateCurrentStep({ name: e.target.value })}
                                        placeholder="e.g. index, user_stats, or default"
                                        className={`${inputClass("sm")} w-full font-mono`}
                                    />
                                </div>
                                {steps.length > 1 && (
                                    <IconButton
                                        className="self-start sm:self-auto"
                                        variant="danger"
                                        aria-label="Delete step"
                                        icon={<TrashIcon />}
                                        onClick={() => handleDeleteStep(activeStepIndex)}
                                        title="Delete step"
                                      />
                                )}
                            </div>

                            {/* Step Request */}
                            <div className="space-y-4">
                                <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                                    Request Details
                                </h5>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                                    <div className="sm:col-span-3">
                                        <label className="block text-xs font-semibold text-fg-secondary mb-1">
                                            Endpoint Path <span className="text-danger-fg">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={currentStep.reqPath}
                                            onChange={(e) => updateCurrentStep({ reqPath: e.target.value })}
                                            placeholder="e.g. /ajax.php?action=index or /api/user"
                                            className={`${inputClass("md")} w-full font-mono`}
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-fg-secondary mb-1">HTTP Method</label>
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
                                        <label className="text-xs font-semibold text-fg-secondary">Request Headers</label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                updateCurrentStep({
                                                    reqHeaders: [...(currentStep.reqHeaders || []), { key: "", value: "" }],
                                                })
                                            }
                                            className="text-accent-fg hover:text-accent-strong text-xs font-semibold cursor-pointer"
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
                                                className={`${inputClass("sm")} flex-1 font-mono`}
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
                                                className={`${inputClass("sm")} flex-1 font-mono`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentStep({
                                                        reqHeaders: (currentStep.reqHeaders || []).filter((_, i) => i !== idx),
                                                    })
                                                }
                                                className="text-fg-subtle hover:text-danger-fg p-1 cursor-pointer"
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
                                        <label className="text-xs font-semibold text-fg-secondary">Query Parameters</label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                updateCurrentStep({
                                                    reqQueryParams: [...(currentStep.reqQueryParams || []), { key: "", value: "" }],
                                                })
                                            }
                                            className="text-accent-fg hover:text-accent-strong text-xs font-semibold cursor-pointer"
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
                                                className={`${inputClass("sm")} flex-1 font-mono`}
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
                                                className={`${inputClass("sm")} flex-1 font-mono`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentStep({
                                                        reqQueryParams: (currentStep.reqQueryParams || []).filter((_, i) => i !== idx),
                                                    })
                                                }
                                                className="text-fg-subtle hover:text-danger-fg p-1 cursor-pointer"
                                                title="Remove param"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Chained Step Exports */}
                            <div className="pt-4 border-t border-line space-y-3">
                                <div className="flex items-center justify-between">
                                    <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                                        Exported Variables (Chained Steps)
                                    </h5>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updateCurrentStep({
                                                exports: [...(currentStep.exports || []), { key: "", value: "" }],
                                            })
                                        }
                                        className="text-accent-fg hover:text-accent-strong text-xs font-semibold cursor-pointer shrink-0"
                                    >
                                        + Add Export
                                    </button>
                                </div>

                                {(currentStep.exports || []).length === 0 ? (
                                    <div className="p-3 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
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
                                                    className={`${inputClass("sm")} flex-1 font-mono`}
                                                />
                                                <span className="text-xs text-fg-subtle">=</span>
                                                <input
                                                    type="text"
                                                    value={exp.value}
                                                    onChange={(e) => {
                                                        const copy = [...(currentStep.exports || [])];
                                                        copy[idx] = { ...copy[idx], value: e.target.value };
                                                        updateCurrentStep({ exports: copy });
                                                    }}
                                                    placeholder="JSON Path (e.g. response.id)"
                                                    className={`${inputClass("sm")} flex-1 font-mono`}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateCurrentStep({
                                                            exports: (currentStep.exports || []).filter((_, i) => i !== idx),
                                                        })
                                                    }
                                                    className="text-fg-subtle hover:text-danger-fg p-1 cursor-pointer"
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
                            <div className="pt-4 border-t border-line space-y-4">
                                <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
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
                                                        ? "border-accent-line bg-surface shadow-xs ring-1 ring-accent-soft"
                                                        : "border-line-strong bg-raised/70"
                                                } space-y-2`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-fg">{field.label}</span>
                                                    {isConfigured && (
                                                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-accent-soft text-accent-strong">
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
                                                        className={`${inputClass("sm")} flex-1 font-mono`}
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
                            <div className="pt-4 border-t border-line space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <h5 className="text-xs font-bold text-fg uppercase tracking-wider">
                                            Custom Metrics Extractions
                                        </h5>
                                        <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>
                                            {(currentStep.response.custom || []).length} custom
                                        </span>
                                    </div>
                                    <Button
                                        className="self-start sm:self-auto"
                                        size="sm"
                                        icon={<PlusIcon />}
                                        onClick={handleAddCustomMetric}
                                    >
                                        Add Custom Metric
                                    </Button>
                                </div>

                                {(currentStep.response.custom || []).length === 0 ? (
                                    <div className="p-4 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                                        No custom metrics for this step yet.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-semibold text-fg-muted px-3 py-1">
                                            <div className="sm:col-span-4">Metric Key (Identifier)</div>
                                            <div className="sm:col-span-3">Data Type</div>
                                            <div className="sm:col-span-4">JSON Path</div>
                                            <div className="sm:col-span-1 text-right">Action</div>
                                        </div>

                                        {(currentStep.response.custom || []).map((cm) => (
                                            <div
                                                key={cm.id}
                                                className="p-3 sm:p-2 rounded-xl border border-line-strong bg-surface grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                                            >
                                                <div className="sm:col-span-4">
                                                    <input
                                                        type="text"
                                                        value={cm.key}
                                                        onChange={(e) => handleUpdateCustomMetric(cm.id, { key: e.target.value })}
                                                        placeholder="e.g. hnr_count"
                                                        className={`${inputClass("sm")} w-full font-mono`}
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
                                                        className={`${inputClass("sm")} w-full font-mono`}
                                                    />
                                                </div>
                                                <div className="sm:col-span-1 flex justify-end">
                                                    <IconButton
                                                        variant="danger-ghost"
                                                        size="sm"
                                                        aria-label="Delete custom metric"
                                                        icon={<TrashIcon />}
                                                        onClick={() => handleDeleteCustomMetric(cm.id)}
                                                        title="Delete custom metric"
                                                      />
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
