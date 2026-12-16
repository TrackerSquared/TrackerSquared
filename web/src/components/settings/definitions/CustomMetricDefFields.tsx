import { CustomSelect, type CustomSelectOption } from "../../common/CustomSelect";
import { HeroIcon } from "../../common/HeroIcon";
import { inputClass } from "../../ui/formStyles";
import { useMetricIcons } from "../../../hooks/useMetricIcons";
import { CUSTOM_METRIC_TYPES, type CustomMetricDefFormItem, type CustomMetricType } from "../../../utils/definitions";

const TYPE_OPTIONS = CUSTOM_METRIC_TYPES.map((t) => ({ value: t, label: t }));

interface CustomMetricDefFieldsProps {
    metric: CustomMetricDefFormItem;
    onChange: (patch: Partial<CustomMetricDefFormItem>) => void;
}

// The key, name, type and icon of one declared custom metric, as an 11-column
// grid: on the Metrics tab beside a delete button, and in a step row when the
// step declares a new metric.
export function CustomMetricDefFields({ metric, onChange }: CustomMetricDefFieldsProps) {
    const icons = useMetricIcons();
    // Until the icons load, the current one is still offered so the trigger shows it.
    const names = icons ? Object.keys(icons).sort() : metric.icon ? [metric.icon] : [];
    const iconOptions: CustomSelectOption[] = [
        { value: "", label: "None", description: "Uses the default icon" },
        ...names.map((name) => ({ value: name, label: name, icon: <HeroIcon name={name} className="size-4" /> })),
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
            <div className="sm:col-span-3">
                <input
                    type="text"
                    value={metric.key}
                    onChange={(e) => onChange({ key: e.target.value })}
                    placeholder="Key, e.g. hnrCount"
                    aria-label="Custom metric key"
                    className={`${inputClass("sm")} w-full font-mono`}
                />
            </div>
            <div className="sm:col-span-3">
                <input
                    type="text"
                    value={metric.name}
                    onChange={(e) => onChange({ name: e.target.value })}
                    placeholder="Name, e.g. HnR Count"
                    aria-label="Custom metric name"
                    className={`${inputClass("sm")} w-full`}
                />
            </div>
            <div className="sm:col-span-2">
                <CustomSelect
                    value={metric.type}
                    onChange={(val) => onChange({ type: val as CustomMetricType })}
                    options={TYPE_OPTIONS}
                    aria-label="Custom metric type"
                    className="w-full"
                />
            </div>
            <div className="sm:col-span-3">
                <CustomSelect
                    value={metric.icon}
                    onChange={(val) => onChange({ icon: val })}
                    options={iconOptions}
                    searchable
                    searchPlaceholder="Search icons"
                    aria-label="Custom metric icon"
                    className="w-full"
                />
            </div>
        </div>
    );
}
