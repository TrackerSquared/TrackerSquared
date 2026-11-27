import React from "react";
import type { StandardMetricKey, MetricKey } from "../../../types/tracker";
import { METRIC_REGISTRY } from "../../../utils/metricRegistry";
import type { StepFormState } from "./definitionTypes";
import { CheckIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";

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

interface MetricsSectionProps {
    formMetrics: StandardMetricKey[];
    setFormMetrics: React.Dispatch<React.SetStateAction<StandardMetricKey[]>>;
    formBufferRatio: string;
    setFormBufferRatio: (ratio: string) => void;
    steps: StepFormState[];
}

// What the tracker reports, and the buffer ratio buffer is worked out against.
export function MetricsSection({ formMetrics, setFormMetrics, formBufferRatio, setFormBufferRatio, steps }: MetricsSectionProps) {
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
            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h4 className="text-xs font-semibold text-fg uppercase tracking-wider">
                            Supported Metrics
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-3xs font-bold bg-accent-soft text-accent-strong border border-accent-line">
                            {formMetrics.length} of {AVAILABLE_METRICS.length} Enabled
                        </span>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 text-xs">
                        {steps.length > 0 && (
                            <button
                                type="button"
                                onClick={handleInferMetricsFromSteps}
                                className="inline-flex items-center gap-1 text-fg-muted hover:text-accent-fg font-medium px-2 py-1 rounded-lg hover:bg-muted transition-colors cursor-pointer"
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
                            className="text-accent-fg hover:text-accent-strong font-semibold px-2 py-1 transition-colors cursor-pointer"
                        >
                            Select All
                        </button>
                        <span className="text-fg-faint">|</span>
                        <button
                            type="button"
                            onClick={handleResetToRequiredMetrics}
                            className="text-fg-muted hover:text-danger-fg font-medium px-2 py-1 transition-colors cursor-pointer"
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
                                        ? "border-accent-line bg-accent-soft/50 cursor-default"
                                        : isSelected
                                        ? "border-focus bg-accent-soft/20 shadow-2xs ring-1 ring-focus/30 cursor-pointer"
                                        : "border-line-strong bg-raised hover:border-line-emphasis hover:bg-muted cursor-pointer"
                                }`}
                            >
                                <div className="shrink-0">
                                    <div
                                        className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${
                                            isRequired || isSelected
                                                ? "bg-accent text-on-solid"
                                                : "border border-line-emphasis bg-raised"
                                        }`}
                                    >
                                        {(isSelected || isRequired) && (
                                            <CheckIcon className="w-2.5 h-2.5" strokeWidth={3.5} />
                                        )}
                                    </div>
                                </div>
                                <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                                    <span className="text-xs font-semibold text-fg truncate">
                                        {config?.label || metricKey}
                                    </span>
                                    {isRequired ? (
                                        <span className="px-1.5 py-0.2 rounded text-3xs font-bold bg-accent-soft text-accent-strong shrink-0">
                                            Required
                                        </span>
                                    ) : (
                                        <span className="text-3xs font-mono text-fg-subtle shrink-0">
                                            {metricKey}
                                        </span>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Buffer ratio, which buffer is worked out against */}
            <div className="pt-4 border-t border-line-subtle">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="definition-buffer-ratio" className="block text-xs font-semibold text-fg-secondary mb-1">
                            Buffer Ratio
                        </label>
                        <input
                            id="definition-buffer-ratio"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={formBufferRatio}
                            onChange={(e) => setFormBufferRatio(e.target.value)}
                            placeholder="1.0"
                            aria-describedby="definition-buffer-ratio-help"
                            className={`${inputClass("md")} w-full font-mono`}
                        />
                        <p id="definition-buffer-ratio-help" className="mt-1 text-3xs text-fg-subtle">
                            The ratio the site works buffer out against: upload ÷ ratio − download. Leave empty for 1.0.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
