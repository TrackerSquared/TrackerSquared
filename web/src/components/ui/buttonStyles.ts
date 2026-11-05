// The app's buttons. Use at most one primary button per card.
// - primary: the main action. secondary: everything else.
// - danger: deletes or breaks something. ghost: quiet actions in a toolbar or list.
// - success: only for showing an action just worked (see StatusButton).
export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost" | "success";
// md for headers, footers and forms; sm for rows, chips and tight toolbars.
export type ButtonSize = "sm" | "md";

// Every variant has a border (transparent on the solid ones) so a primary and a
// secondary button side by side are the same height.
const BASE =
    "inline-flex items-center justify-center text-xs border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

const VARIANTS: Record<ButtonVariant, string> = {
    primary: "font-bold text-white bg-blue-600 border-transparent hover:bg-blue-700 active:bg-blue-800 shadow-xs",
    secondary:
        "font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700",
    danger: "font-bold text-white bg-rose-600 border-transparent hover:bg-rose-700 active:bg-rose-800 shadow-xs",
    ghost: "font-semibold text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800",
    success: "font-bold text-white bg-emerald-600 border-transparent hover:bg-emerald-700 shadow-xs",
};

// Icons inside a text button are drawn at 14px whatever size they were made at.
const SIZES: Record<ButtonSize, string> = {
    md: "gap-1.5 px-4 py-2 rounded-xl [&_svg]:w-3.5 [&_svg]:h-3.5",
    sm: "gap-1.5 px-3 py-1.5 rounded-lg [&_svg]:w-3.5 [&_svg]:h-3.5",
};

// Icon-only buttons are square and match the height of a text button of the
// same size, with the icon drawn at 16px.
const ICON_SIZES: Record<ButtonSize, string> = {
    md: "p-2 rounded-xl [&_svg]:w-4 [&_svg]:h-4",
    sm: "p-1.5 rounded-lg [&_svg]:w-4 [&_svg]:h-4",
};

// Icon-only buttons have their own looks: they carry no label, so they stay
// quiet until hovered. danger is for a delete icon (danger-ghost without the
// border, for table rows); danger-solid is the "are you sure" state of one
// (see ConfirmIconButton).
export type IconButtonVariant = "secondary" | "ghost" | "danger" | "danger-ghost" | "danger-solid";

const ICON_VARIANTS: Record<IconButtonVariant, string> = {
    secondary:
        "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700",
    ghost: "text-slate-400 dark:text-slate-500 border-transparent hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800",
    danger: "text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 dark:hover:border-rose-900",
    "danger-ghost": "text-slate-400 dark:text-slate-500 border-transparent hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40",
    "danger-solid": "text-white bg-rose-600 border-transparent hover:bg-rose-700 active:bg-rose-800 shadow-xs",
};

// The classes for a text button, for things that aren't a <button> but should
// look like one, such as a router <Link>.
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md"): string {
    return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}

export function iconButtonClass(variant: IconButtonVariant = "secondary", size: ButtonSize = "md"): string {
    return `${BASE} ${ICON_VARIANTS[variant]} ${ICON_SIZES[size]}`;
}

// Old names, kept while pages move over to <Button> and buttonClass(). New code
// should use those instead.
export const PRIMARY_BUTTON_CLASS = buttonClass("primary");
export const SECONDARY_BUTTON_CLASS = buttonClass("secondary");
export const ICON_BUTTON_CLASS = iconButtonClass("secondary");
