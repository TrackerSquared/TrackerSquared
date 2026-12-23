import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import {
    type StepFormState,
    type ResponseFieldKey,
    RESPONSE_FIELDS,
} from "./definitionTypes";
import type { FieldExtractor } from "../../../types/tracker";
import { CustomSelect } from "../../common/CustomSelect";
import { Button, IconButton } from "../../ui/Button";
import { ChevronRightIcon, PlusIcon, TrashIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";
import { Switch } from "../../common/Switch";
import {
    TRACKER_EVENT_KINDS,
    newCustomMetricDef,
    newCustomMetricRowId,
    type CustomMetricDefFormItem,
    type CustomMetricFormItem,
    type TrackerEventFormItem,
    type TrackerEventsForm,
} from "../../../utils/definitions";
import { TRACKER_EVENT_KIND_LABELS, type TrackerEventKind } from "../../../types/trackerEvents";
import { timeZoneOptions } from "../../../ui/tracker-events/trackerEventsUi";
import { CustomMetricDefFields } from "./CustomMetricDefFields";
import { Alert } from "../../ui/Alert";
import { AnimatedHeight } from "../../common/AnimatedHeight";
import { FadeSwap, Segmented } from "../../common/Transitions";
import type { ApiPreview } from "./useApiPreview";
import { ApiTestButton, StatusChip } from "./ApiTestButton";
import { ApiResponseJson } from "./ApiResponseJson";
import { MapValueButton } from "./MapValueButton";
import type { JsonTreeMapping } from "./JsonTree";
import { applyMapping, optionsByPath, readResult, removeMapping, targetOptions, type MapTarget, type ReadResult } from "./responseMapping";

const METHOD_OPTIONS = [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
];

// The declared metrics a step row can pick, by name with the key and type
// beside it. A key the row already uses but that isn't declared any more (say
// it was renamed) stays listed so the row shows what it reads.
function customMetricOptions(declared: CustomMetricDefFormItem[], current: string) {
    const options = declared
        .filter((m) => m.key.trim())
        .map((m) => ({ value: m.key.trim(), label: m.name.trim() || m.key.trim(), description: `${m.key.trim()} · ${m.type}` }));
    if (current && !options.some((o) => o.value === current)) {
        options.push({ value: current, label: current, description: "Not declared" });
    }
    return [...options, { value: NEW_CUSTOM_METRIC, label: "+ New custom metric…", description: "Declare it here" }];
}

// The option that declares a new metric from a step row. Starts with a NUL so it
// can't clash with a key anyone types.
const NEW_CUSTOM_METRIC = "\u0000new";

const REVEAL_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

const FIELD_LABEL = "block text-2xs font-semibold text-fg-muted mb-1";

// The zones the browser knows, plus "Not set", plus a saved zone the browser
// doesn't know so it still shows rather than looking empty.
function locationOptions(location: string) {
    const zones = timeZoneOptions();
    const unknown = location && !zones.some((z) => z.value === location)
        ? [{ value: location, label: location, description: "Not known to this browser" }]
        : [];
    return [{ value: "", label: "Not set" }, ...unknown, ...zones];
}

interface ScrapingPipelineSectionProps {
    steps: StepFormState[];
    setSteps: React.Dispatch<React.SetStateAction<StepFormState[]>>;
    activeStepIndex: number;
    setActiveStepIndex: (idx: number) => void;
    handleAddStep: () => void;
    handleDeleteStep: (idx: number) => void;
    updateCurrentStep: (patch: Partial<StepFormState>) => void;
    updateStepResponseField: (fieldKey: ResponseFieldKey, patch: Partial<FieldExtractor>) => void;
    // The custom metrics the definition declares, which a step can read. A step
    // row can also declare a new one.
    customMetrics: CustomMetricDefFormItem[];
    setCustomMetrics: React.Dispatch<React.SetStateAction<CustomMetricDefFormItem[]>>;
    // Testing the steps against a tracker, kept by the editor while the
    // definition is open.
    preview: ApiPreview;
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
    customMetrics,
    setCustomMetrics,
    preview,
}: ScrapingPipelineSectionProps) {
    const currentStep = steps[activeStepIndex] || steps[0];
    // The step's response as the fields that read it, or as the JSON it came in.
    const [responseView, setResponseView] = useState<"fields" | "json">("fields");
    // The Test popup, opened from its arrow, from Test before there's anywhere
    // to fetch from, or from the JSON view's empty state.
    const [testOpen, setTestOpen] = useState(false);
    const stepNames = steps.map((s, i) => s.name.trim() || `step_${i + 1}`);
    // Test: fetch this step straight away once there's somewhere to fetch
    // from, opening the popup to show why when it fails; otherwise open the
    // popup to choose where.
    const test = async () => {
        if (!preview.sourceLabel) {
            setTestOpen(true);
            return;
        }
        if (await preview.runFetch()) setTestOpen(false);
        else setTestOpen(true);
    };
    // What the server reads for one of the current step's fields from its
    // fetched response, shown under the field.
    const activeProcessed = preview.processedFor(activeStepIndex);
    const stepOptions = currentStep ? targetOptions(currentStep, customMetrics) : [];
    const readFor = (matches: (target: MapTarget) => boolean): ReadResult | null => {
        if (!activeProcessed) return null;
        const option = stepOptions.find((o) => matches(o.target));
        return option ? readResult(option, activeProcessed, customMetrics) : null;
    };
    const mapping: JsonTreeMapping | undefined = currentStep && {
        readBy: new Map(
            [...optionsByPath(currentStep, customMetrics)].map(([path, options]) => [
                path,
                options.map((o) => ({ label: o.label, unlink: () => updateCurrentStep(removeMapping(currentStep, o.target, path)) })),
            ]),
        ),
        renderPicker: (path) => (
            <MapValueButton
                path={path}
                options={stepOptions}
                onPick={(target, mode) => updateCurrentStep(applyMapping(currentStep, target, path, mode))}
                onUnlink={(target) => updateCurrentStep(removeMapping(currentStep, target, path))}
            />
        ),
    };
    const fetchedStep = preview.runFor(activeStepIndex)?.fetched;
    const stale = fetchedStep ? preview.staleReason(activeStepIndex) : null;
    // Step rows declaring a new metric, by row id, to the id of the declaration
    // they're filling in. Only open while the fields are shown; the declaration
    // itself is in customMetrics from the start.
    const [declaring, setDeclaring] = useState<Record<string, string>>({});

    const handleAddCustomMetric = () => {
        const newMetric: CustomMetricFormItem = {
            id: newCustomMetricRowId(),
            key: "",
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

    const handleUpdateTrackerEvent = (kind: TrackerEventKind, patch: Partial<TrackerEventFormItem>) => {
        if (!currentStep) return;
        updateCurrentStep({
            response: {
                ...currentStep.response,
                tracker_events: {
                    ...currentStep.response.tracker_events,
                    [kind]: { ...currentStep.response.tracker_events[kind], ...patch },
                },
            },
        });
    };

    const handleChooseCustomMetric = (rowId: string, value: string) => {
        if (value !== NEW_CUSTOM_METRIC) {
            handleUpdateCustomMetric(rowId, { key: value });
            return;
        }
        const def = newCustomMetricDef();
        setCustomMetrics((prev) => [...prev, def]);
        handleUpdateCustomMetric(rowId, { key: "" });
        setDeclaring((prev) => ({ ...prev, [rowId]: def.id }));
    };

    // Edits the declaration a row is filling in. The row reads whatever key it ends up with.
    const handleUpdateDeclaring = (rowId: string, defId: string, patch: Partial<CustomMetricDefFormItem>) => {
        setCustomMetrics((prev) => prev.map((m) => (m.id === defId ? { ...m, ...patch } : m)));
        if (patch.key !== undefined) handleUpdateCustomMetric(rowId, { key: patch.key.trim() });
    };

    const stopDeclaring = (rowId: string) =>
        setDeclaring((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });

    // Deleting a row that declared a metric leaves the declaration, to delete on the Metrics tab.
    const handleDeleteCustomMetric = (id: string) => {
        stopDeclaring(id);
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
                                        className={`w-4 h-4 rounded-full flex items-center justify-center text-3xs font-bold ${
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

                            {/* Response: the same thing two ways, the fields that read it or the JSON itself */}
                            <div className="pt-4 border-t border-line space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <h5 className="text-xs font-bold text-fg uppercase tracking-wider">Response</h5>
                                        {fetchedStep && <StatusChip step={fetchedStep} />}
                                        {fetchedStep?.content_type && (
                                            <span className="font-mono text-2xs text-fg-muted truncate">{fetchedStep.content_type}</span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <ApiTestButton
                                            open={testOpen}
                                            setOpen={setTestOpen}
                                            onTest={test}
                                            preview={preview}
                                            stepNames={stepNames}
                                            activeStepIndex={activeStepIndex}
                                            setActiveStepIndex={setActiveStepIndex}
                                        />
                                        <Segmented
                                            size="sm"
                                            value={responseView}
                                            options={[
                                                ["fields", "Fields"],
                                                ["json", "JSON"],
                                            ]}
                                            onChange={setResponseView}
                                            aria-label="Show the response as"
                                        />
                                    </div>
                                </div>
                                {stale && (
                                    <Alert tone="warning">
                                        This response is out of date: {stale}. Fetch again to see what the tracker sends now.
                                    </Alert>
                                )}
                                {fetchedStep?.error && <Alert tone="error">{fetchedStep.error}</Alert>}
                                {preview.hasRuns && preview.processProblem && <p className="text-2xs text-danger-fg">{preview.processProblem}</p>}
                                {activeProcessed?.error && <Alert tone="error">{activeProcessed.error}</Alert>}
                            </div>

                            {/* Fields and JSON fade into each other, the height easing between them */}
                            <AnimatedHeight>
                            <FadeSwap swapKey={responseView} className="space-y-6">
                            {responseView === "json" ? (
                                <ApiResponseJson
                                    preview={preview}
                                    activeStepIndex={activeStepIndex}
                                    stepIds={steps.map((s) => s.id)}
                                    stepNames={stepNames}
                                    setActiveStepIndex={setActiveStepIndex}
                                    mapping={mapping}
                                    onTest={test}
                                    onChooseSource={() => setTestOpen(true)}
                                />
                            ) : (
                                <>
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
                                                    <div key={idx}>
                                                        <div className="flex items-center gap-2">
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
                                                        <ReadLine read={readFor((t) => t.kind === "export" && t.name === exp.key.trim())} />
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
                                                const fieldState = currentStep.response[field.key] || { path: "" };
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
                                                                <span className="px-1.5 py-0.2 rounded text-3xs font-bold bg-accent-soft text-accent-strong">
                                                                    Mapped
                                                                </span>
                                                            )}
                                                        </div>
                                                        <input
                                                            type="text"
                                                            value={String(fieldState.path || "")}
                                                            onChange={(e) => updateStepResponseField(field.key, { path: e.target.value })}
                                                            placeholder="JSON path (e.g. response.userstats.uploaded)"
                                                            className={`${inputClass("sm")} w-full font-mono`}
                                                        />
                                                        <ReadLine read={readFor((t) => t.kind === "field" && t.key === field.key)} />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Freeleech Events: keyed by step so each step opens on its own content */}
                                    <FreeleechEventsBlock
                                        key={currentStep.id}
                                        events={currentStep.response.tracker_events}
                                        onChange={handleUpdateTrackerEvent}
                                        read={(kind) => readFor((t) => t.kind === "event" && t.eventKind === kind && t.part === "endsAt")}
                                    />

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
                                                Read Custom Metric
                                            </Button>
                                        </div>

                                        {(currentStep.response.custom || []).length === 0 ? (
                                            <div className="p-4 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                                                This step doesn't read any custom metrics.
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-2xs font-semibold text-fg-muted px-3 py-1">
                                                    <div className="sm:col-span-5">Metric</div>
                                                    <div className="sm:col-span-6">JSON Path</div>
                                                    <div className="sm:col-span-1 text-right">Action</div>
                                                </div>

                                                {(currentStep.response.custom || []).map((cm) => {
                                                    const declaringDef = customMetrics.find((m) => m.id === declaring[cm.id]);
                                            const customRead = readFor((t) => t.kind === "custom" && t.metricKey === cm.key);
                                                    return (
                                                        <div
                                                            key={cm.id}
                                                            className="p-3 sm:p-2 rounded-xl border border-line-strong bg-surface space-y-2"
                                                        >
                                                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                                                <div className="sm:col-span-5">
                                                                    {declaringDef ? (
                                                                        <div className="px-2.5 py-1.5 text-xs font-semibold text-accent-fg truncate">
                                                                            New metric{declaringDef.name.trim() || declaringDef.key.trim() ? `: ${declaringDef.name.trim() || declaringDef.key.trim()}` : ""}
                                                                        </div>
                                                                    ) : (
                                                                        <CustomSelect
                                                                            value={cm.key}
                                                                            onChange={(val) => handleChooseCustomMetric(cm.id, val)}
                                                                            options={customMetricOptions(customMetrics, cm.key)}
                                                                            placeholder="Choose a metric"
                                                                            aria-label="Custom metric"
                                                                            className="w-full"
                                                                        />
                                                                    )}
                                                                </div>
                                                                <div className="sm:col-span-6">
                                                                    <input
                                                                        type="text"
                                                                        value={cm.path}
                                                                        onChange={(e) => handleUpdateCustomMetric(cm.id, { path: e.target.value })}
                                                                        placeholder="e.g. response.hnr_count"
                                                                        aria-label="JSON path"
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
                                                                {/* Its own row under the path, so the metric, path and delete stay level */}
                                                                {customRead && (
                                                                    <div className="sm:col-start-6 sm:col-span-6 -mt-2">
                                                                        <ReadLine read={customRead} />
                                                                    </div>
                                                                )}
                                                            </div>
                                                            {declaringDef && (
                                                                <div className="p-2 rounded-lg bg-well border border-line-subtle space-y-2">
                                                                    <CustomMetricDefFields
                                                                        metric={declaringDef}
                                                                        onChange={(patch) => handleUpdateDeclaring(cm.id, declaringDef.id, patch)}
                                                                    />
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <p className="text-3xs text-fg-subtle">
                                                                            Declared for the whole definition, so other steps can read it too. Edit it later on the Metrics tab.
                                                                        </p>
                                                                        <Button size="sm" onClick={() => stopDeclaring(cm.id)}>
                                                                            Done
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                            </FadeSwap>
                            </AnimatedHeight>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

// What the server read for a field from the fetched response, under its input.
function ReadLine({ read }: { read: ReadResult | null }) {
    if (!read) return null;
    return (
        <p className={`text-3xs mt-1 ${read.ok ? "text-success-fg" : "text-danger-fg"}`}>
            {read.ok ? "Reads " : ""}
            <span className="font-semibold">{read.text}</span>
        </p>
    );
}

interface FreeleechEventsBlockProps {
    events: TrackerEventsForm;
    onChange: (kind: TrackerEventKind, patch: Partial<TrackerEventFormItem>) => void;
    // What the server reads for each kind from the fetched response.
    read: (kind: TrackerEventKind) => ReadResult | null;
}

// Where a step reads site and personal freeleech. Collapsed unless the step
// already reads one. Each kind is switched on, then needs an end time path, an active flag path, or both.
function FreeleechEventsBlock({ events, onChange, read }: FreeleechEventsBlockProps) {
    const enabled = TRACKER_EVENT_KINDS.filter((kind) => events[kind].enabled);
    const [open, setOpen] = useState(enabled.length > 0);

    return (
        <div className="pt-4 border-t border-line">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex items-center gap-2 cursor-pointer text-left"
            >
                <ChevronRightIcon className={`w-3.5 h-3.5 text-fg-muted transition-transform ${open ? "rotate-90" : ""}`} />
                <h5 className="text-xs font-bold text-fg uppercase tracking-wider">Freeleech Events</h5>
                <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>
                    {enabled.length === 0 ? "Off" : enabled.map((kind) => TRACKER_EVENT_KIND_LABELS[kind]).join(", ")}
                </span>
            </button>

            <Reveal show={open}>
                <div className="pt-4 space-y-3">
                    <p className="text-xs text-fg-muted">
                        Fill in an end time path, an active flag path, or both. A future end time means freeleech is
                        running. With an active flag, false means none and the end time isn't read. Without one, an
                        empty, zero or past end time means none. If the tracker only has a flag, leave the end time
                        empty and you'll be asked for the end date when freeleech starts.
                    </p>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                        {TRACKER_EVENT_KINDS.map((kind) => {
                            const item = events[kind];
                            const label = TRACKER_EVENT_KIND_LABELS[kind];
                            const needsZone = item.format.includes("MST") && !item.location;
                            return (
                                <div
                                    key={kind}
                                    className={`p-3 rounded-xl border transition-all ${
                                        item.enabled
                                            ? "border-accent-line bg-surface shadow-xs ring-1 ring-accent-soft"
                                            : "border-line-strong bg-raised/70"
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-fg">{label}</span>
                                        <Switch
                                            size="sm"
                                            checked={item.enabled}
                                            onChange={(enabled) => onChange(kind, { enabled })}
                                            aria-label={`Read ${label.toLowerCase()}`}
                                        />
                                    </div>
                                    <Reveal show={item.enabled}>
                                        <div className="pt-3 space-y-3">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className={FIELD_LABEL}>End time path</label>
                                                    <input
                                                        type="text"
                                                        value={item.endsAtPath}
                                                        onChange={(e) => onChange(kind, { endsAtPath: e.target.value })}
                                                        placeholder="freeleech_until"
                                                        className={`${inputClass("sm")} w-full font-mono`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={FIELD_LABEL}>Active flag path</label>
                                                    <input
                                                        type="text"
                                                        value={item.activePath}
                                                        onChange={(e) => onChange(kind, { activePath: e.target.value })}
                                                        placeholder="is_freeleech"
                                                        className={`${inputClass("sm")} w-full font-mono`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={FIELD_LABEL}>Time format</label>
                                                    <input
                                                        type="text"
                                                        value={item.format}
                                                        onChange={(e) => onChange(kind, { format: e.target.value })}
                                                        placeholder="1/2/2006 3:04 PM MST"
                                                        className={`${inputClass("sm")} w-full font-mono`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={FIELD_LABEL}>Time zone</label>
                                                    <CustomSelect
                                                        value={item.location}
                                                        onChange={(val) => onChange(kind, { location: val })}
                                                        options={locationOptions(item.location)}
                                                        searchable
                                                        searchPlaceholder="Search zones"
                                                        className="w-full"
                                                        aria-label={`${label} time zone`}
                                                    />
                                                </div>
                                            </div>
                                            {needsZone && (
                                                <p className="text-2xs font-semibold text-warning-fg">
                                                    This format reads a zone name, so pick a time zone: on its own, EST would be read as UTC.
                                                </p>
                                            )}
                                            <ReadLine read={read(kind)} />
                                        </div>
                                    </Reveal>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </Reveal>
        </div>
    );
}

// Opens and closes by height. Children carry their own top padding, so the gap
// above them shrinks with the rest instead of jumping. Overflow is visible once
// open so focus rings aren't clipped.
function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.div
                    initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                    animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                    exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                    transition={REVEAL_TRANSITION}
                >
                    {children}
                </motion.div>
            )}
        </AnimatePresence>
    );
}
