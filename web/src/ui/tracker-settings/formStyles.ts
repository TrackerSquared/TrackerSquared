// Shared Tailwind classes for the tracker setup wizard and edit drawer, matching
// the automation editor's look.
export const INPUT_CLASS =
    "w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400 dark:placeholder-slate-500 disabled:opacity-50";

export const LABEL_CLASS = "text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block";

export const HELP_CLASS = "text-[11px] text-slate-500 dark:text-slate-400 leading-snug";

export { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../../components/ui/buttonStyles";

// A bordered group of related fields, like the sections in the automation editor.
export const SECTION_CLASS =
    "rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4";

export function alertClass(kind: "success" | "error" | "info" | "warning"): string {
    const base = "flex items-start gap-2.5 p-3.5 border rounded-xl text-xs";
    switch (kind) {
        case "success":
            return `${base} bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300`;
        case "error":
            return `${base} bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300`;
        case "warning":
            return `${base} bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300`;
        default:
            return `${base} bg-blue-50/70 dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/50 text-blue-800 dark:text-blue-300`;
    }
}
