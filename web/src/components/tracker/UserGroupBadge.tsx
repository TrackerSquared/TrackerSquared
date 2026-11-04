import { memo } from "react";
import { formatTimestamp } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { CHIP_CLASS } from "../ui/chipStyles";

export interface UserGroupBadgeProps {
  groupName?: string | null;
  tier?: number | null;
  track?: string | null;
  timestamp?: Date | null;
  size?: "xs" | "sm" | "md" | "lg";
  variant?: "default" | "subtle" | "header";
  showTrack?: boolean;
  className?: string;
}

export const UserGroupBadge = memo(function UserGroupBadge({
  groupName,
  tier,
  track,
  timestamp,
  size = "sm",
  variant = "default",
  showTrack = true,
  className = "",
}: UserGroupBadgeProps) {
  const { settings } = useSettings();

  if (!groupName) return null;

  const tooltip = timestamp
    ? `Rank: ${groupName}${tier != null ? ` (Tier ${tier})` : ""}${
        track ? ` • ${track}` : ""
      }\nRecorded on ${formatTimestamp(timestamp, settings.timeFormat)}`
    : `Rank: ${groupName}${tier != null ? ` (Tier ${tier})` : ""}${track ? ` • ${track}` : ""}`;

  // Sizing configurations
  const sizeClasses = {
    // Matches the other small tags it's shown alongside.
    xs: CHIP_CLASS,
    sm: "px-2 py-0.5 text-xs font-medium gap-1.5",
    md: "px-2.5 py-1 text-xs font-semibold gap-1.5",
    lg: "px-3 py-1.5 text-sm font-bold gap-2",
  }[size];

  // Visual variants
  const variantClasses = {
    default:
      "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30 shadow-2xs",
    subtle:
      "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700",
    header:
      "bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/25 shadow-2xs font-bold",
  }[variant];

  return (
    <span
      className={`inline-flex items-center rounded-full shrink-0 select-none cursor-default transition-colors ${sizeClasses} ${variantClasses} ${className}`}
      title={tooltip}
    >
      {/* Tier Shield Icon */}
      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 dark:bg-blue-400 shrink-0" />

      {/* Main Group Name */}
      <span className="truncate">{groupName}</span>

      {/* Optional Track Pill */}
      {showTrack && track && (
        <span className="text-[10px] font-normal opacity-75 border-l border-current/25 pl-1 truncate">
          {track}
        </span>
      )}
    </span>
  );
});
