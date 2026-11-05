// Shared classes for form fields, so every input looks and focuses alike.

// The app's one focus ring. Text fields show it whenever they're focused;
// buttons and other controls only on keyboard focus (FOCUS_VISIBLE_RING).
export const FOCUS_RING = "focus:outline-none focus:ring-2 focus:ring-blue-500";
export const FOCUS_VISIBLE_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

// md for forms and search boxes; sm for compact fields in rows and editors.
export type InputSize = "sm" | "md";

const INPUT_BASE = `text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`;

const INPUT_SIZES: Record<InputSize, string> = {
    md: "px-3 py-2 rounded-xl",
    sm: "px-2.5 py-1.5 rounded-lg",
};

// A text, number or date field. Width comes from the caller (w-full, w-24, flex-1).
export function inputClass(size: InputSize = "md"): string {
    return `${INPUT_BASE} ${INPUT_SIZES[size]}`;
}

// A full-width md field, the usual case in forms.
export const INPUT_CLASS = `w-full ${inputClass("md")}`;

export const LABEL_CLASS = "text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block";

export const HELP_CLASS = "text-[11px] text-slate-500 dark:text-slate-400 leading-snug";
