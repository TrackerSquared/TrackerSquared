// The app's buttons. Use at most one primary button per card.
// - primary: the main action. secondary: everything else.
// - danger: deletes or breaks something. ghost: quiet actions in a toolbar or list.
// - success: only for showing an action just worked (see StatusButton).
import { FOCUS_VISIBLE_RING } from "./formStyles";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost" | "success";
// md for headers, footers and forms; sm for rows, chips and tight toolbars.
export type ButtonSize = "sm" | "md";

// Every variant has a border (transparent on the solid ones) so a primary and a
// secondary button side by side are the same height. The focus ring sits a
// little outside the button so it shows on the solid colours too.
const BASE = `inline-flex items-center justify-center text-xs border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_VISIBLE_RING} focus-visible:ring-offset-2 focus-visible:ring-offset-surface`;

const VARIANTS: Record<ButtonVariant, string> = {
    primary: "font-bold text-on-solid bg-accent border-transparent hover:bg-accent-hover active:brightness-90 shadow-xs",
    secondary:
        "font-semibold text-fg-secondary bg-raised border-line-strong hover:bg-muted",
    danger: "font-bold text-on-solid bg-danger border-transparent hover:bg-danger-hover active:brightness-90 shadow-xs",
    ghost: "font-semibold text-fg-muted border-transparent hover:text-fg hover:bg-muted",
    success: "font-bold text-on-solid bg-success border-transparent hover:bg-success-hover shadow-xs",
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
        "text-fg-muted hover:text-fg bg-raised border-line-strong hover:bg-muted",
    ghost: "text-fg-subtle border-transparent hover:text-fg hover:bg-muted",
    danger: "text-fg-subtle bg-raised border-line-strong hover:text-danger-fg hover:bg-danger-soft hover:border-danger-line",
    "danger-ghost": "text-fg-subtle border-transparent hover:text-danger-fg hover:bg-danger-soft",
    "danger-solid": "text-on-solid bg-danger border-transparent hover:bg-danger-hover active:brightness-90 shadow-xs",
};

// The classes for a text button, for things that aren't a <button> but should
// look like one, such as a router <Link>.
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md"): string {
    return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}

export function iconButtonClass(variant: IconButtonVariant = "secondary", size: ButtonSize = "md"): string {
    return `${BASE} ${ICON_VARIANTS[variant]} ${ICON_SIZES[size]}`;
}
