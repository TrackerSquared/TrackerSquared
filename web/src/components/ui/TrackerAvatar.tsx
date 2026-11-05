import { useState } from "react";
import { getDefinitionIconUrl } from "../../api/definitions";

export interface TrackerAvatarProps {
  // The definition slug the icon is stored under. No slug, no icon request.
  slug?: string;
  name?: string;
  size?: "2xs" | "xs" | "sm" | "md" | "lg" | "xl" | "profile";
  variant?: "dark" | "blue";
  className?: string;
  iconKey?: string | number;
  // Fallback text when there's no icon, usually the definition's
  // abbreviation. Defaults to the first letter of the name.
  label?: string;
}

const SIZE_STYLES = {
  // Inline with a line of text, e.g. dropdown options.
  "2xs": "w-5 h-5 text-[7px] rounded-md",
  xs: "w-7 h-7 text-[10px] rounded-lg",
  sm: "w-8 h-8 text-[11px] rounded-lg",
  md: "w-11 h-11 text-base rounded-xl",
  lg: "w-13 h-13 text-xl rounded-2xl",
  xl: "w-16 h-16 text-2xl rounded-2xl",
  // The tracker page header. The icon sits padded inside (see below).
  profile: "w-20 h-20 text-2xl rounded-3xl",
};

// Most tracker icons are small favicons. At the profile size an icon is drawn
// at most this many times its own size, so a 32px favicon stays sharp and
// gets more padding rather than going blurry.
const PROFILE_MAX_UPSCALE = 2;

const VARIANT_FALLBACK_STYLES = {
  dark: "bg-gradient-to-br from-slate-800 to-slate-950 text-white font-bold tracking-tight shadow-2xs",
  blue: "bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 font-extrabold shadow-2xs",
};

export function TrackerAvatar({
  slug,
  name,
  size = "sm",
  variant = "dark",
  className = "",
  iconKey,
  label,
}: TrackerAvatarProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  // The loaded icon's own width, for capping how far the profile size scales it.
  const [natural, setNatural] = useState<{ source: string; width: number } | null>(null);
  const currentSource = `${slug ?? ""}:${iconKey ?? ""}`;
  const hasError = failedSource === currentSource;

  const initial = label
    ? label.slice(0, 3).toUpperCase()
    : name
    ? name.charAt(0).toUpperCase()
    : "T";

  const sizeClasses = SIZE_STYLES[size] || SIZE_STYLES.sm;

  if (slug && !hasError) {
    const iconUrl = getDefinitionIconUrl(slug, iconKey);
    const isProfile = size === "profile";
    // SVGs without a width report 0: they scale freely.
    const naturalWidth = natural?.source === currentSource ? natural.width : 0;
    const maxSize = isProfile && naturalWidth > 0 ? naturalWidth * PROFILE_MAX_UPSCALE : undefined;
    return (
      <div
        className={`bg-white dark:bg-slate-800 shadow-2xs flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-inset ring-black/10 dark:ring-white/10 ${isProfile ? "p-3" : ""} ${sizeClasses} ${className}`}
        title={name || label || slug}
      >
        <img
          src={iconUrl}
          alt={name || label || slug}
          onError={() => setFailedSource(currentSource)}
          onLoad={isProfile ? (e) => setNatural({ source: currentSource, width: e.currentTarget.naturalWidth }) : undefined}
          style={maxSize ? { maxWidth: maxSize, maxHeight: maxSize } : undefined}
          className={`w-full h-full select-none block ${isProfile ? "object-contain rounded-xl" : "object-cover"}`}
          loading="lazy"
        />
      </div>
    );
  }


  const fallbackVariant = VARIANT_FALLBACK_STYLES[variant] || VARIANT_FALLBACK_STYLES.dark;

  return (
    <div
      className={`flex items-center justify-center shrink-0 ${sizeClasses} ${fallbackVariant} ${className}`}
      title={name || label || slug}
    >
      {initial}
    </div>
  );
}
