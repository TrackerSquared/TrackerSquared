import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import { Button, IconButton } from "../../ui/Button";
import { PlusIcon, TrashIcon } from "../../ui/icons";
import { newCustomMetricDef, type CustomMetricDefFormItem } from "../../../utils/definitions";
import { CustomMetricDefFields } from "./CustomMetricDefFields";

interface CustomMetricsSectionProps {
    metrics: CustomMetricDefFormItem[];
    setMetrics: React.Dispatch<React.SetStateAction<CustomMetricDefFormItem[]>>;
}

// Every custom metric the definition declares: what they're called, their type
// and icon. Steps on the API tab can declare new ones as they read them; this
// is where to edit them, and to declare ones only the userscript reports.
export function CustomMetricsSection({ metrics, setMetrics }: CustomMetricsSectionProps) {
    const update = (id: string, patch: Partial<CustomMetricDefFormItem>) =>
        setMetrics((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));

    return (
        <div className="pt-4 border-t border-line-subtle space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <h4 className="text-xs font-semibold text-fg uppercase tracking-wider">Custom Metrics</h4>
                    <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>{metrics.length} declared</span>
                </div>
                <Button
                    className="self-start sm:self-auto"
                    size="sm"
                    icon={<PlusIcon />}
                    onClick={() => setMetrics((prev) => [...prev, newCustomMetricDef()])}
                >
                    Add Custom Metric
                </Button>
            </div>

            {metrics.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">
                    No custom metrics. Add one for anything the site reports beyond the standard metrics.
                </div>
            ) : (
                <div className="space-y-2">
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-2xs font-semibold text-fg-muted px-3 py-1">
                        <div className="sm:col-span-3">Key</div>
                        <div className="sm:col-span-3">Name</div>
                        <div className="sm:col-span-2">Type</div>
                        <div className="sm:col-span-3">Icon</div>
                        <div className="sm:col-span-1 text-right">Action</div>
                    </div>

                    {metrics.map((m) => (
                        <div
                            key={m.id}
                            className="p-3 sm:p-2 rounded-xl border border-line-strong bg-surface grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                            <div className="sm:col-span-11">
                                <CustomMetricDefFields metric={m} onChange={(patch) => update(m.id, patch)} />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                                <IconButton
                                    variant="danger-ghost"
                                    size="sm"
                                    aria-label="Delete custom metric"
                                    icon={<TrashIcon />}
                                    onClick={() => setMetrics((prev) => prev.filter((x) => x.id !== m.id))}
                                    title="Delete custom metric"
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
