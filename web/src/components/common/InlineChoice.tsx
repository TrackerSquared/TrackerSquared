import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { CheckIcon } from "../ui/icons";

export interface InlineChoiceOption<T extends string> {
    value: T;
    // Shown in the sentence.
    label: string;
    // Shown in the list, when the sentence's word alone wouldn't read well.
    menuLabel?: string;
}

interface InlineChoiceProps<T extends string> {
    value: T;
    options: readonly InlineChoiceOption<T>[];
    onChange: (value: T) => void;
    "aria-label": string;
    width?: number;
}

// A word inside a sentence that can be changed, e.g. the "week" in
// "25 GiB / TiB / week". Dashed underline; clicking opens a short list. The
// list is portalled to <body> so cards can't clip it.
export function InlineChoice<T extends string>({ value, options, onChange, "aria-label": label, width = 160 }: InlineChoiceProps<T>) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(width, "left");
    const current = options.find((o) => o.value === value)?.label ?? value;

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-label={`${label}: ${current}`}
                className={`font-semibold text-accent-fg border-b border-dashed border-accent-line hover:text-accent-strong cursor-pointer rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                    isOpen ? "bg-accent-soft" : ""
                }`}
            >
                {current}
            </button>

            {position &&
                createPortal(
                    <motion.div
                        ref={panelRef}
                        role="listbox"
                        aria-label={label}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.12 }}
                        style={{ position: "fixed", top: position.top, left: position.left, width }}
                        className="z-[60] rounded-xl bg-surface border border-line shadow-xl p-1"
                    >
                        {options.map((o) => {
                            const selected = o.value === value;
                            return (
                                <button
                                    key={o.value}
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    onClick={() => {
                                        onChange(o.value);
                                        close();
                                        buttonRef.current?.focus();
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer ${
                                        selected ? "bg-accent-soft text-accent-strong font-semibold" : "text-fg hover:bg-muted"
                                    }`}
                                >
                                    {o.menuLabel ?? o.label}
                                    {selected && <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.5} />}
                                </button>
                            );
                        })}
                    </motion.div>,
                    document.body
                )}
        </>
    );
}
