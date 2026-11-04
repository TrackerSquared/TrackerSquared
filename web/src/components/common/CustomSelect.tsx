import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

export interface CustomSelectOption<T extends string = string> {
    value: T;
    label: string;
    description?: string;
    // Shown before the label, in the list and on the trigger when selected.
    icon?: ReactNode;
    // Shown at the right of the row in the list, e.g. a count.
    meta?: ReactNode;
    disabled?: boolean;
}

interface CustomSelectProps<T extends string> {
    value: T;
    onChange: (value: T) => void;
    options: CustomSelectOption<T>[];
    className?: string;
    triggerClassName?: string;
    dropdownClassName?: string;
    placeholder?: string;
    disabled?: boolean;
    // xs: inline in a sentence or a dense row. sm: the compact default.
    // toolbar: beside the toolbars' search boxes. md: full-size form inputs.
    size?: "xs" | "sm" | "toolbar" | "md";
    id?: string;
    "aria-label"?: string;
    // Muted text before the value on the trigger, e.g. "Status:".
    prefix?: string;
    // A small heading at the top of the open list, e.g. "Filter by status".
    heading?: string;
    // Tints the trigger, e.g. to show a filter is narrowing the results.
    highlighted?: boolean;
    // Lets you type into the select to filter the list by label or description.
    searchable?: boolean;
    // What the empty search box says when nothing is selected yet.
    searchPlaceholder?: string;
}

const TRIGGER_SIZES = {
    xs: "px-2 py-1 text-xs",
    sm: "px-2.5 py-1.5 text-xs",
    toolbar: "px-3 py-2 text-xs shadow-2xs",
    md: "px-3 py-2 text-sm shadow-2xs",
};

const LIST_MAX_HEIGHT = 256;
const GAP = 4;

// The app's one select. The list is portalled to <body> with fixed
// coordinates, so drawers and scrolling cards can't clip it, and it opens
// upwards when there's no room below. Works from the keyboard like a native
// select: arrows, Home/End, Enter or Space, Escape, and typing a letter.
// A searchable select turns into a text box while open, so you type straight
// into it to filter the list.
export function CustomSelect<T extends string = string>({
    value,
    onChange,
    options,
    className = "",
    triggerClassName = "",
    dropdownClassName = "",
    placeholder = "Select...",
    disabled = false,
    size = "sm",
    id,
    "aria-label": ariaLabel,
    prefix,
    heading,
    highlighted = false,
    searchable = false,
    searchPlaceholder = "Search...",
}: CustomSelectProps<T>) {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(-1);
    const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    // Set by close(true). A searchable trigger is swapped for the text box
    // while open, so it can only be focused again once it's back.
    const refocusRef = useRef(false);
    const listId = useId();

    const needle = query.trim().toLowerCase();
    const visibleOptions = needle
        ? options.filter(
              (opt) => opt.label.toLowerCase().includes(needle) || opt.description?.toLowerCase().includes(needle)
          )
        : options;

    const selectedOption = options.find((opt) => opt.value === value);

    const open = (initialQuery = "") => {
        if (disabled) return;
        setQuery(initialQuery);
        // A typed letter filters the list, so start from its first match.
        setActiveIndex(initialQuery ? 0 : Math.max(0, options.findIndex((opt) => opt.value === value && !opt.disabled)));
        setPosition(null);
        setIsOpen(true);
    };

    const close = (refocus = false) => {
        refocusRef.current = refocus;
        setIsOpen(false);
    };

    useEffect(() => {
        if (isOpen || !refocusRef.current) return;
        refocusRef.current = false;
        triggerRef.current?.focus();
    }, [isOpen]);

    // Focuses the text box as it appears, with the caret after any letter
    // typed to open it.
    useLayoutEffect(() => {
        if (!isOpen || !searchable || !inputRef.current) return;
        const input = inputRef.current;
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    }, [isOpen, searchable]);

    const handleSelect = (opt: CustomSelectOption<T>) => {
        if (opt.disabled) return;
        if (opt.value !== value) onChange(opt.value);
        close(true);
    };

    // Places the list under the trigger, or above it when it would run off
    // the bottom of the screen. Runs before paint, so it never shows misplaced.
    useLayoutEffect(() => {
        if (!isOpen || !rootRef.current) return;
        const rect = rootRef.current.getBoundingClientRect();
        const listHeight = Math.min(panelRef.current?.scrollHeight ?? LIST_MAX_HEIGHT, LIST_MAX_HEIGHT);
        const below = window.innerHeight - rect.bottom - GAP - 8;
        const above = rect.top - GAP - 8;
        const openUp = below < listHeight && above > below;
        const maxHeight = Math.min(LIST_MAX_HEIGHT, openUp ? above : below);
        const width = rect.width;
        setPosition({
            top: openUp ? rect.top - GAP - Math.min(listHeight, maxHeight) : rect.bottom + GAP,
            left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(width, 160) - 8)),
            width,
            maxHeight,
        });
    }, [isOpen, needle]);

    // Closes on an outside click, or when the page scrolls or resizes under it.
    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node;
            if (!panelRef.current?.contains(target) && !rootRef.current?.contains(target)) setIsOpen(false);
        };
        const onScroll = (e: Event) => {
            if (!panelRef.current?.contains(e.target as Node)) setIsOpen(false);
        };
        const onResize = () => setIsOpen(false);
        document.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("resize", onResize);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", onResize);
        };
    }, [isOpen]);

    // Keeps the highlighted row in view while moving through a long list.
    useEffect(() => {
        if (!isOpen || activeIndex < 0) return;
        panelRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
    }, [isOpen, activeIndex]);

    const moveActive = (from: number, step: 1 | -1) => {
        for (let i = 1; i <= visibleOptions.length; i++) {
            const next = (from + step * i + visibleOptions.length) % visibleOptions.length;
            if (!visibleOptions[next].disabled) return next;
        }
        return -1;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        if (!isOpen) {
            if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
                e.preventDefault();
                open();
            } else if (searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                // Typing on a closed searchable select starts the search.
                e.preventDefault();
                open(e.key);
            }
            return;
        }
        switch (e.key) {
            case "ArrowDown":
            case "ArrowUp":
                e.preventDefault();
                setActiveIndex((i) => moveActive(i, e.key === "ArrowDown" ? 1 : -1));
                break;
            case "Home":
            case "End":
                e.preventDefault();
                setActiveIndex(moveActive(e.key === "Home" ? -1 : visibleOptions.length, e.key === "Home" ? 1 : -1));
                break;
            case "Enter":
                e.preventDefault();
                if (visibleOptions[activeIndex]) handleSelect(visibleOptions[activeIndex]);
                break;
            case "Escape":
                e.preventDefault();
                close(true);
                break;
            case "Tab":
                close();
                break;
            case " ":
                // A space belongs to the search text when there's a search box.
                if (searchable) break;
                e.preventDefault();
                if (visibleOptions[activeIndex]) handleSelect(visibleOptions[activeIndex]);
                break;
            default:
                // Without a search box, typing a letter jumps to the next match.
                if (!searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    const letter = e.key.toLowerCase();
                    const start = activeIndex + 1;
                    for (let i = 0; i < visibleOptions.length; i++) {
                        const idx = (start + i) % visibleOptions.length;
                        const opt = visibleOptions[idx];
                        if (!opt.disabled && opt.label.toLowerCase().startsWith(letter)) {
                            setActiveIndex(idx);
                            break;
                        }
                    }
                }
        }
    };

    const activeId = isOpen && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined;

    const chevron = (
        <svg
            className={`w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 transition-transform duration-150 ${
                isOpen ? "rotate-180 text-blue-600 dark:text-blue-400" : ""
            }`}
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2.5"
            stroke="currentColor"
            aria-hidden
        >
            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
    );

    const triggerShape = `w-full flex items-center justify-between gap-2 ${TRIGGER_SIZES[size]} rounded-xl border transition-all text-left`;
    const openColors = "border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100";

    return (
        <div ref={rootRef} className={`relative inline-block ${className}`}>
            {searchable && isOpen ? (
                <div className={`${triggerShape} ${openColors} cursor-text ${triggerClassName}`} onClick={() => inputRef.current?.focus()}>
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                        {!query && selectedOption?.icon}
                        <input
                            ref={inputRef}
                            id={id}
                            type="text"
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setActiveIndex(0);
                            }}
                            onKeyDown={handleKeyDown}
                            role="combobox"
                            aria-label={ariaLabel ?? searchPlaceholder}
                            aria-haspopup="listbox"
                            aria-expanded
                            aria-controls={listId}
                            aria-activedescendant={activeId}
                            aria-autocomplete="list"
                            autoComplete="off"
                            spellCheck={false}
                            placeholder={selectedOption?.label ?? searchPlaceholder}
                            className="flex-1 min-w-0 p-0 border-0 bg-transparent font-medium focus:outline-none focus:ring-0 placeholder:font-normal placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                    </span>
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label="Close"
                        // Keeps focus in the text box until the list closes.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                            e.stopPropagation();
                            close(true);
                        }}
                        className="shrink-0 cursor-pointer"
                    >
                        {chevron}
                    </button>
                </div>
            ) : (
                <button
                    ref={triggerRef}
                    id={id}
                    type="button"
                    disabled={disabled}
                    role="combobox"
                    aria-label={ariaLabel}
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? listId : undefined}
                    aria-activedescendant={activeId}
                    onClick={() => (isOpen ? close() : open())}
                    onKeyDown={handleKeyDown}
                    className={`${triggerShape} select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-50 disabled:cursor-not-allowed ${
                        isOpen
                            ? openColors
                            : highlighted
                              ? "border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600"
                    } ${triggerClassName}`}
                >
                    <span className="flex items-center gap-2 min-w-0">
                        {selectedOption?.icon}
                        <span className="truncate font-medium">
                            {prefix && <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">{prefix}</span>}
                            {selectedOption ? (
                                selectedOption.label
                            ) : (
                                <span className="text-slate-400 dark:text-slate-500">{placeholder}</span>
                            )}
                        </span>
                    </span>
                    {chevron}
                </button>
            )}

            {createPortal(
                <AnimatePresence>
                    {isOpen && (
                        <motion.div
                            ref={panelRef}
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.12 }}
                            style={{
                                position: "fixed",
                                top: position?.top ?? 0,
                                left: position?.left ?? 0,
                                minWidth: position?.width,
                                width: size === "md" ? position?.width : undefined,
                                maxHeight: position?.maxHeight ?? LIST_MAX_HEIGHT,
                                visibility: position ? "visible" : "hidden",
                            }}
                            className={`z-[60] ${size === "md" ? "" : "w-max max-w-xs"} rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1 overflow-y-auto overscroll-contain ${dropdownClassName}`}
                        >
                            {heading && (
                                <div className="px-3 pt-1 pb-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                    {heading}
                                </div>
                            )}
                            <div role="listbox" id={listId} aria-label={ariaLabel ?? heading}>
                                {visibleOptions.length === 0 && (
                                    <div className="px-3 py-3 text-xs text-slate-400 dark:text-slate-500 text-center">No matches</div>
                                )}
                                {visibleOptions.map((opt, index) => {
                                    const isSelected = opt.value === value;
                                    const isActive = index === activeIndex;
                                    return (
                                        <div
                                            key={opt.value}
                                            id={`${listId}-${index}`}
                                            data-index={index}
                                            role="option"
                                            aria-selected={isSelected}
                                            aria-disabled={opt.disabled || undefined}
                                            // Keeps focus on the trigger or search box while clicking.
                                            onMouseDown={(e) => e.preventDefault()}
                                            onMouseEnter={() => !opt.disabled && setActiveIndex(index)}
                                            onClick={() => handleSelect(opt)}
                                            className={`w-full px-3 py-1.5 text-xs text-left flex items-center justify-between gap-3 transition-colors ${
                                                opt.disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                                            } ${
                                                isSelected
                                                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold"
                                                    : isActive
                                                      ? "bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                                      : "text-slate-700 dark:text-slate-300"
                                            } ${isSelected && isActive ? "ring-1 ring-inset ring-blue-200 dark:ring-blue-900" : ""}`}
                                        >
                                            <span className="flex items-center gap-2 min-w-0">
                                                {opt.icon}
                                                <span className="min-w-0">
                                                    <span className="block truncate">{opt.label}</span>
                                                    {opt.description && (
                                                        <span className="block text-[10px] text-slate-400 dark:text-slate-500 truncate font-normal">
                                                            {opt.description}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                            {opt.meta !== undefined && (
                                                <span className="shrink-0 text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500">{opt.meta}</span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>,
                document.body
            )}
        </div>
    );
}
