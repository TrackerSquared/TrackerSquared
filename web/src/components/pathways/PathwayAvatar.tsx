import { TrackerAvatar, type TrackerAvatarProps } from "../ui/TrackerAvatar";
import type { PathwayLinks } from "../../hooks/usePathways";

interface PathwayAvatarProps {
    name: string;
    abbr?: string;
    links: PathwayLinks;
    size?: TrackerAvatarProps["size"];
}

// A tracker's icon when the app has a definition for it, otherwise its
// abbreviation. Only asks for an icon that exists, so the directory doesn't
// fire a 404 for every tracker.
export function PathwayAvatar({ name, abbr, links, size = "sm" }: PathwayAvatarProps) {
    return (
        <TrackerAvatar
            slug={links.definitionSlugs.get(name)}
            label={abbr || name}
            name={name}
            size={size}
            variant={links.trackerSlugs.has(name) ? "blue" : "dark"}
        />
    );
}
