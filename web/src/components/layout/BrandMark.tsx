// The app's name and its logo, shared by the navbar and the sign-in screen.
export const APP_NAME = "Tracker²";

const SIZES = {
    sm: "w-4 h-4",
    md: "w-9 h-9",
    lg: "w-12 h-12",
};

// The logo keeps its own brand colours in every theme, so it's the favicon
// itself (web/public/favicon.svg). Replace that file to change the logo. The
// corner radius matches the favicon's (128 on the 1024 canvas) so the shadow
// follows its corners.
export function BrandMark({ size = "md" }: { size?: keyof typeof SIZES }) {
    return <img src="/favicon.svg" alt="" className={`${SIZES[size]} shrink-0 rounded-[12.5%] shadow-xs`} aria-hidden />;
}
