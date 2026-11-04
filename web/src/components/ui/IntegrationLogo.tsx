// Logos for the external services the app integrates with. The images live in
// web/public, so Vite copies them into the build as-is and the Go binary serves
// them from the site root.
const LOGOS = {
    qui: { src: "qui.svg", alt: "qui" },
    prowlarr: { src: "prowlarr.svg", alt: "Prowlarr" },
} as const;

const SIZES = {
    xs: "w-4 h-4",
    sm: "w-7 h-7",
    // Matches the other source icons' tiles.
    tile: "w-9 h-9",
    md: "w-10 h-10",
};

interface IntegrationLogoProps {
    name: keyof typeof LOGOS;
    size?: keyof typeof SIZES;
    // Greyed out, e.g. for a source that's switched off.
    muted?: boolean;
    className?: string;
}

export function IntegrationLogo({ name, size = "md", muted = false, className = "" }: IntegrationLogoProps) {
    const logo = LOGOS[name];
    return (
        <img
            src={`${import.meta.env.BASE_URL}${logo.src}`}
            alt={logo.alt}
            className={`${SIZES[size]} shrink-0 object-contain select-none transition ${muted ? "grayscale opacity-50" : ""} ${className}`}
            draggable={false}
        />
    );
}
