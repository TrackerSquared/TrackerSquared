interface SelectCheckboxProps {
    checked: boolean;
    // Some but not all rows selected, for a header checkbox.
    indeterminate?: boolean;
    // `shiftKey` is true for a shift-click, to select a range.
    onToggle: (shiftKey: boolean) => void;
    label: string;
    disabled?: boolean;
}

// A row or header checkbox for selectable tables. Clicking it doesn't also
// click the row it sits in, so rows can still expand on click.
export function SelectCheckbox({ checked, indeterminate = false, onToggle, label, disabled = false }: SelectCheckboxProps) {
    return (
        <input
            type="checkbox"
            checked={checked}
            readOnly
            disabled={disabled}
            ref={(el) => {
                if (el) el.indeterminate = indeterminate && !checked;
            }}
            onClick={(e) => {
                e.stopPropagation();
                onToggle(e.shiftKey);
            }}
            aria-label={label}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        />
    );
}
