import { useState, useMemo, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type { TargetProgression, Tracker, TrackerStats } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import {
  computeTargetProgress,
  formatTargetTitle,
} from "../../utils/targetEvaluation";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import {
  PerkUnlockIcon,
  MilestoneSignpostIcon,
  UserGroupBadgeIcon,
} from "../tracker/ProgressionIcons";
import { TargetRowDrawer } from "./TargetRowDrawer";
import { CriteriaChips } from "./CriteriaChips";
import { UnlockPill } from "../tracker/UnlockPill";
import { trackerPath } from "../../utils/trackers";
import { IconButton } from "../ui/Button";
import { ChevronDownIcon, TrashIcon } from "../ui/icons";

export interface TargetRowProps {
  target: TargetProgression;
  tracker?: Tracker;
  trackerStats?: TrackerStats | null;
  customMetrics?: Record<string, unknown>;
  unitSystem?: UnitSystemOption;
  onDelete: (targetId: number, trackerSlug: string) => void;
  isDeleting?: boolean;
  // Linked to directly (?target=<id>): starts open and scrolls into view.
  focused?: boolean;
}

export function TargetRow({
  target,
  tracker,
  trackerStats,
  customMetrics,
  unitSystem = "binary",
  onDelete,
  isDeleting = false,
  focused = false,
}: TargetRowProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(focused);
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused) rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focused]);

  // Computed progression & ETA
  const {
    group: groupProg,
    milestone: milestoneProg,
    criteriaItems,
    anyOf,
    metCount,
    totalCount,
    isAllMet,
    progressPct: overallProgressPct,
    forecastType,
    etaText,
    dailyVelocityText,
    targetUnlockDate,
    sampleDays,
    noForecastItems,
  } = useMemo(() => {
    return computeTargetProgress(target, tracker, trackerStats, unitSystem, customMetrics);
  }, [target, tracker, trackerStats, unitSystem, customMetrics]);

  const unlocks = groupProg?.unlocks || milestoneProg?.unlocks || [];

  const targetTitle = useMemo(() => {
    return formatTargetTitle(target, tracker);
  }, [target, tracker]);

  const trackerName = tracker?.name || target.tracker_slug;

  return (
    <div
      ref={rowRef}
      className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-2xs ${
        target.is_completed
          ? "bg-surface border-success-line ring-1 ring-success/10"
          : isDrawerOpen
          ? "bg-surface border-focus/40 ring-1 ring-focus/20"
          : "bg-surface border-line hover:border-line-emphasis"
      }`}
    >
      {/* Primary Horizontal Row */}
      <div
        onClick={() => setIsDrawerOpen((prev) => !prev)}
        className="px-4 py-3.5 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 transition-colors cursor-pointer select-none hover:bg-muted"
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsDrawerOpen((prev) => !prev);
          }
        }}
        aria-expanded={isDrawerOpen}
        title={isDrawerOpen ? "Click to collapse details drawer" : "Click to open details drawer"}
      >
        {/* Left: Avatar + Specific Goal Icon + Title & Badges */}
        <div className="flex items-center gap-3 min-w-0 sm:w-72 lg:w-80 shrink-0">
          <TrackerAvatar
            slug={tracker?.slug} label={tracker?.definition?.abbr}
            name={tracker?.name}
            size="sm"
            className="shrink-0 ring-1 ring-line-strong"
          />

          {/* Goal Type Icon Indicator */}
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
              target.is_completed
                ? "bg-success text-on-solid shadow-2xs"
                : target.target_type === "unlock"
                ? "bg-warning-soft text-warning-fg border border-warning-line"
                : target.target_type === "milestone"
                ? "tone-milestone bg-tone-soft text-tone-fg border border-tone-line"
                : "bg-accent-soft text-accent-fg border border-accent-line"
            }`}
          >
            {target.is_completed ? (
              "✓"
            ) : target.target_type === "unlock" ? (
              <PerkUnlockIcon className="w-3.5 h-3.5" />
            ) : target.target_type === "milestone" ? (
              <MilestoneSignpostIcon className="w-3.5 h-3.5" />
            ) : (
              <UserGroupBadgeIcon className="w-3.5 h-3.5" />
            )}
          </span>

          <div className="min-w-0">
            <h4 className="text-sm font-black text-fg tracking-tight truncate">
              {targetTitle}
            </h4>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              {tracker ? (
                <Link
                  to={trackerPath(tracker)}
                  onClick={(e) => e.stopPropagation()}
                  className="text-2xs font-semibold text-fg-muted hover:text-accent-fg transition-colors truncate"
                >
                  {trackerName}
                </Link>
              ) : (
                <span className="text-2xs font-semibold text-fg-muted truncate">{trackerName}</span>
              )}

              {/* Badges: User Group Tier or Milestone (No Perk Unlock bubble) */}
              {target.target_type === "user_group" && (
                <span className="text-3xs font-bold px-1.5 py-0.2 rounded-md bg-accent-soft text-accent-strong ring-1 ring-focus/20">
                  {groupProg?.tier != null ? `Tier ${groupProg.tier}` : "User Group"}
                </span>
              )}

              {target.target_type === "milestone" && (
                <span className="text-3xs font-bold px-1.5 py-0.2 rounded-md tone-milestone bg-tone-soft text-tone-fg ring-1 ring-tone-line">
                  Milestone
                </span>
              )}

              {groupProg?.track && (
                <span className="text-3xs font-semibold px-1.5 py-0.2 rounded-md bg-muted text-fg-muted">
                  {groupProg.track}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Requirements Chips + Unlocks */}
        <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
          <CriteriaChips items={criteriaItems} anyOf={anyOf} />

          {/* Unlock Perks Pills */}
          {unlocks.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
              <div className="h-3 w-px bg-track mx-0.5" />
              {unlocks.map((u, i) => (
                <UnlockPill key={i} unlock={u} definitionName={tracker?.definition?.name} />
              ))}
            </div>
          )}
        </div>

        {/* Right: Progress Bar / ETA / Action Buttons */}
        <div className="flex items-center gap-3 shrink-0 self-end lg:self-center">
          {noForecastItems.length > 0 && !target.is_completed && (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-bold bg-muted text-fg-muted ring-1 ring-line-strong"
              title={`No estimate: ${noForecastItems.map((i) => i.label).join(", ")} ${noForecastItems.length === 1 ? "is a custom metric" : "are custom metrics"} without history`}
            >
              No forecast
            </span>
          )}

          {/* Velocity / Waiting ETA Pill */}
          {etaText && !target.is_completed && (
            forecastType === "waiting" ? (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-bold bg-accent-soft text-accent-strong ring-1 ring-focus/20"
                title={`Waiting on account age: ${etaText}`}
              >
                <svg className="w-3 h-3 opacity-80" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clipRule="evenodd" />
                </svg>
                <span>Waiting: {etaText}</span>
              </span>
            ) : (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-bold bg-warning-soft text-warning-strong ring-1 ring-warning/20"
                title={`Estimated time remaining based on recent upload velocity: ${etaText}`}
              >
                <svg className="w-3 h-3 opacity-80" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clipRule="evenodd" />
                </svg>
                <span>Est: {etaText}</span>
              </span>
            )
          )}

          {/* Progress Bar & Percentage */}
          {target.is_completed ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold bg-success-soft text-success-strong ring-1 ring-success/20">
              <svg className="w-3 h-3 text-success-fg" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clipRule="evenodd" />
              </svg>
              Achieved
            </span>
          ) : (
            <div
              className="flex flex-col items-end gap-1 shrink-0"
              title={`${overallProgressPct}% complete (${metCount} of ${totalCount} criteria satisfied)`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-fg-secondary">
                <span>{overallProgressPct}%</span>
                <span className="text-3xs text-fg-subtle font-normal">
                  ({metCount}/{totalCount})
                </span>
              </div>
              <div className="w-24 sm:w-32 bg-muted h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isAllMet ? "bg-success" : "bg-accent"
                  }`}
                  style={{ width: `${overallProgressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Action: Delete / Unpin */}
          <IconButton
            variant="danger-ghost"
            size="sm"
            busy={isDeleting}
            icon={<TrashIcon />}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(target.id, target.tracker_slug);
            }}
            disabled={isDeleting}
            title="Remove target"
            aria-label="Remove target"
          />

          {/* Drawer Toggle Chevron */}
          <div
            className={`p-1 rounded-lg text-fg-subtle hover:text-fg-secondary transition-transform duration-200 ${
              isDrawerOpen ? "rotate-180 text-accent-fg" : ""
            }`}
            aria-hidden="true"
          >
            <ChevronDownIcon className="w-4 h-4" strokeWidth={2.2} />
          </div>
        </div>
      </div>

      {/* Expandable Drawer Below Row with Smooth Transition */}
      <div
        className={`grid transition-[grid-template-rows] duration-250 ease-in-out ${
          isDrawerOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <TargetRowDrawer
            target={target}
            tracker={tracker}
            unlocks={unlocks}
            criteriaItems={criteriaItems}
            anyOf={anyOf}
            forecastType={forecastType}
            etaText={etaText}
            dailyVelocityText={dailyVelocityText}
            targetUnlockDate={targetUnlockDate}
            sampleDays={sampleDays}
            noForecastItems={noForecastItems}
          />
        </div>
      </div>
    </div>
  );
}
