// The app's name and its T² square, shared by the navbar and the sign-in screen.
export const APP_NAME = "Tracker²";

const SIZES = {
    md: "w-7 h-7 rounded-md text-xs",
    lg: "w-12 h-12 rounded-xl text-lg",
};

export function BrandMark({ size = "md" }: { size?: keyof typeof SIZES }) {
    return (
        <span className={`${SIZES[size]} bg-accent text-on-solid flex items-center justify-center font-black shadow-xs`} aria-hidden>
            T²
        </span>
    );
}
