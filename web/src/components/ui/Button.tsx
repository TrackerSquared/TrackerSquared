// <Button> and <IconButton>: the app's buttons. The looks live in buttonStyles.ts
// so a <Link> can borrow them with buttonClass().
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";
import { SpinnerIcon } from "./icons";
import { buttonClass, iconButtonClass, type ButtonSize, type ButtonVariant, type IconButtonVariant } from "./buttonStyles";

interface CommonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
    size?: ButtonSize;
    // While true, clicks are ignored and a spinner appears if it's slow. The
    // button isn't dimmed, since that flashed on fast requests.
    busy?: boolean;
}

interface ButtonProps extends CommonProps {
    variant?: ButtonVariant;
    // Shown before the label; replaced by the spinner while busy.
    icon?: ReactNode;
    children?: ReactNode;
}

function useBusyClick(busy: boolean, onClick: CommonProps["onClick"]) {
    const showSpinner = useDelayedFlag(busy);
    const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
        if (busy) {
            e.preventDefault();
            return;
        }
        onClick?.(e);
    };
    return { showSpinner, handleClick };
}

export function Button({ variant = "secondary", size = "md", busy = false, icon, children, className = "", type = "button", onClick, ...rest }: ButtonProps) {
    const { showSpinner, handleClick } = useBusyClick(busy, onClick);
    return (
        <button {...rest} type={type} onClick={handleClick} aria-busy={busy || undefined} className={`${buttonClass(variant, size)} ${className}`}>
            {showSpinner ? <SpinnerIcon /> : icon}
            {children}
        </button>
    );
}

interface IconButtonProps extends CommonProps {
    variant?: IconButtonVariant;
    icon: ReactNode;
    // Read out by screen readers and shown as the tooltip unless title is set.
    "aria-label": string;
}

export function IconButton({ variant = "secondary", size = "md", busy = false, icon, className = "", type = "button", title, onClick, ...rest }: IconButtonProps) {
    const { showSpinner, handleClick } = useBusyClick(busy, onClick);
    return (
        <button
            {...rest}
            type={type}
            onClick={handleClick}
            title={title ?? rest["aria-label"]}
            aria-busy={busy || undefined}
            className={`${iconButtonClass(variant, size)} ${className}`}
        >
            {showSpinner ? <SpinnerIcon /> : icon}
        </button>
    );
}
