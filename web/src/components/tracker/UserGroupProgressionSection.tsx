import { useState, useMemo } from "react";
import type { Tracker, TrackerStats } from "../../types/tracker";
import { useTrackerProgression } from "../../hooks/useTrackerProgression";
import { useSettings } from "../../context/SettingsContext";
import { formatRequirementsList, getUnlockInfo } from "../../utils/benefitRegistry";
import { formatDuration } from "../../utils/format";
import { activeGroupTarget, getGroupTypeInfo } from "../../utils/groupUtils";
import { ProgressionRoadmapDrawer } from "./ProgressionRoadmapDrawer";
import { MetricIcon, UnlockIcon } from "./ProgressionIcons";
import { UnlockPill } from "./UnlockPill";
import { RANK_COLOR, toneStyle } from "../../utils/theme";
import { StatSectionHeading } from "./StatSectionHeading";
import { ChevronDownIcon } from "../ui/icons";
import { customMetricDefs } from "../../utils/customMetrics";

export interface UserGroupProgressionSectionProps {
  tracker: Tracker;
  stats?: TrackerStats;
  currentUpload?: number | null;
  currentDownload?: number | null;
  currentRatio?: number | null;
  currentSeedsize?: number | null;
  currentAvgSeedtime?: number | null;
  currentBonus?: number | null;
  currentUploads?: number | null;
  customMetrics?: Record<string, unknown>;
  // Fades the card while it shows the previous range's figures.
  dimClass?: string;
  initialExpanded?: boolean;
}

export function UserGroupProgressionSection({
  tracker,
  stats,
  currentUpload,
  currentDownload,
  currentRatio,
  currentSeedsize,
  currentAvgSeedtime,
  currentBonus,
  currentUploads,
  customMetrics,
  dimClass = "",
  initialExpanded = false,
}: UserGroupProgressionSectionProps) {
  const { settings } = useSettings();
  const [isExpanded, setIsExpanded] = useState<boolean>(initialExpanded);
  const [prevInitialExpanded, setPrevInitialExpanded] = useState<boolean>(initialExpanded);
  const [timeAnchor] = useState<number>(() => Date.now());

  if (initialExpanded !== prevInitialExpanded) {
    setPrevInitialExpanded(initialExpanded);
    if (initialExpanded) {
      setIsExpanded(true);
    }
  }

  const {
    progression,
    events,
    targets,
    setTarget,
    removeTarget,
  } = useTrackerProgression(tracker.slug);

  // Fallback to definition user groups if progression API hasn't resolved
  const groups = useMemo(() => {
    if (progression && progression.length > 0) return progression;
    const defGroups = tracker.definition?.user_groups;
    if (!defGroups || defGroups.length === 0) return [];
    return defGroups.map((g) => ({
      ...g,
      remaining: {},
      is_met: false,
    }));
  }, [progression, tracker.definition?.user_groups]);

  // Account age in seconds from tracker.join_date
  const accountAgeSeconds = useMemo(() => {
    if (!tracker.join_date) return null;
    const joinMs = new Date(tracker.join_date).getTime();
    if (isNaN(joinMs) || joinMs <= 0) return null;
    const diffSec = (timeAnchor - joinMs) / 1000;
    return diffSec > 0 ? diffSec : null;
  }, [tracker.join_date, timeAnchor]);

  // Combined stats object
  const currentStats = useMemo(() => {
    return {
      upload: currentUpload,
      download: currentDownload,
      ratio: currentRatio,
      seedsize: currentSeedsize,
      avgSeedtimeSeconds: currentAvgSeedtime,
      accountAgeSeconds,
      uploads: currentUploads,
      bonusPoints: currentBonus,
      customMetrics,
      customMetricDefs: customMetricDefs(tracker.definition),
    };
  }, [
    currentUpload,
    currentDownload,
    currentRatio,
    currentSeedsize,
    currentAvgSeedtime,
    accountAgeSeconds,
    currentUploads,
    currentBonus,
    customMetrics,
    tracker.definition,
  ]);

  // Current active group identification
  const latestEvent = tracker.last_group_event || (events.length > 0 ? events[0] : null);
  const currentGroupName = latestEvent?.to_group || null;

  const currentGroup = useMemo(() => {
    if (!currentGroupName || groups.length === 0) return null;
    return groups.find((g) => g.name === currentGroupName) || null;
  }, [currentGroupName, groups]);

  // Last event timestamp / tenure
  const lastEventDate = latestEvent?.timestamp;
  const tenureText = useMemo(() => {
    if (!lastEventDate) return null;
    const diffSec = (timeAnchor - new Date(lastEventDate).getTime()) / 1000;
    if (diffSec <= 0) return "Just updated";
    return `Holding rank for ${formatDuration(diffSec)}`;
  }, [lastEventDate, timeAnchor]);

  // Candidate next groups
  const candidateNextGroups = useMemo(() => {
    if (groups.length === 0) return [];

    if (!currentGroup) {
      // If user has no current group, next group is tier 1 (or lowest non-zero tier)
      const lowestTier = Math.min(...groups.map((g) => g.tier));
      return groups.filter((g) => g.tier === (lowestTier === 0 ? 1 : lowestTier));
    }

    // If user has a current group, find groups with tier > currentGroup.tier
    const higherGroups = groups.filter((g) => g.tier > currentGroup.tier);
    if (higherGroups.length === 0) return [];

    const nextTier = Math.min(...higherGroups.map((g) => g.tier));
    const nextTierGroups = higherGroups.filter((g) => g.tier === nextTier);

    // If current group has a specific track, prioritize that track
    if (currentGroup.track) {
      const sameTrackGroup = nextTierGroups.filter((g) => g.track === currentGroup.track);
      if (sameTrackGroup.length > 0) return sameTrackGroup;
    }

    return nextTierGroups;
  }, [groups, currentGroup]);

  // Active next target group selection (if multiple candidate paths exist)
  const [selectedNextIdx, setSelectedNextIdx] = useState<number>(0);
  const nextTargetGroup = candidateNextGroups[selectedNextIdx] || candidateNextGroups[0] || null;

  // Lowest uncompleted rank target, if any
  const pinnedGroup = useMemo(() => {
    const target = activeGroupTarget(targets, groups);
    if (!target) return null;
    return groups.find((g) => g.name === target.target_ref) || null;
  }, [targets, groups]);

  // If a user group is pinned as a target goal, show that rank; otherwise show next rank
  const activeTargetGroup = pinnedGroup || nextTargetGroup;

  // Active target group requirements list
  const activeTargetReqs = useMemo(() => {
    if (!activeTargetGroup) return [];
    return formatRequirementsList(
      activeTargetGroup.requirements || {},
      activeTargetGroup.remaining,
      currentStats,
      settings.unitSystem
    );
  }, [activeTargetGroup, currentStats, settings.unitSystem]);

  // Active target group overall progress percentage
  const activeTargetProgressPct = useMemo(() => {
    if (activeTargetReqs.length === 0) return 0;
    const metCount = activeTargetReqs.filter((r) => r.isMet).length;
    const totalCount = activeTargetReqs.length;
    return Math.round((metCount / totalCount) * 100);
  }, [activeTargetReqs]);

  // Current group met requirements list
  const currentGroupReqs = useMemo(() => {
    if (!currentGroup) return [];
    return formatRequirementsList(
      currentGroup.requirements || {},
      undefined,
      currentStats,
      settings.unitSystem
    );
  }, [currentGroup, currentStats, settings.unitSystem]);

  const currentTypeInfo = useMemo(() => getGroupTypeInfo(currentGroup), [currentGroup]);
  const activeTargetTypeInfo = useMemo(() => getGroupTypeInfo(activeTargetGroup), [activeTargetGroup]);

  // Daily upload velocity from stats delta for ETA calculation
  const dailyUploadSpeed = useMemo(() => {
    if (!stats || !stats.start || !stats.end) return null;
    const durationMs = new Date(stats.end).getTime() - new Date(stats.start).getTime();
    const days = durationMs / (1000 * 60 * 60 * 24);
    if (days <= 0.1) return null;
    const uploadDelta = stats.delta?.upload;
    if (uploadDelta == null || uploadDelta <= 0) return null;
    return uploadDelta / days; // bytes per day
  }, [stats]);

  // ETA calculation to active target
  const targetEta = useMemo(() => {
    if (!activeTargetGroup || !dailyUploadSpeed) return null;
    const uploadReq = activeTargetGroup.requirements?.upload;
    if (uploadReq == null) return null;
    const currentUp = currentStats.upload ?? 0;
    const diff = uploadReq - currentUp;
    if (diff <= 0) return null;
    const days = diff / dailyUploadSpeed;
    if (!Number.isFinite(days) || days <= 0) return null;
    if (days > 365) return `~${(days / 365).toFixed(1)} years at current rate`;
    if (days > 30) return `~${(days / 30).toFixed(1)} months at current rate`;
    return `~${Math.ceil(days)} days at current rate`;
  }, [activeTargetGroup, dailyUploadSpeed, currentStats.upload]);


  // If no user groups exist in definition, don't render this section
  if (groups.length === 0 && (!tracker.definition?.milestones || tracker.definition.milestones.length === 0)) {
    return null;
  }

  return (
    <section className="space-y-3 pt-2">
      <StatSectionHeading
        title="User Group Progression"
        icon={
          <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5m.75-9 3-3 2.143 2.143L15.75 6" />
          </svg>
        }
      />

      {/* Main Container Card */}
      <div
        className={`bg-surface border border-line rounded-xl p-4 shadow-xs space-y-3.5 ${dimClass}`}
      >
        {/* Collapsed Interactive Region: Only this part triggers hover and open/close */}
        <div
          onClick={() => setIsExpanded((prev) => !prev)}
          className="rounded-xl -m-2 p-2 hover:bg-muted transition-colors duration-150 cursor-pointer select-none group/toggle space-y-3.5"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setIsExpanded((prev) => !prev);
            }
          }}
          aria-expanded={isExpanded}
          title={isExpanded ? "Click to collapse progression roadmap" : "Click to view full progression roadmap"}
        >
          {/* Collapsed 2-Column Hero Card: Current Rank (Left) vs Next Target (Right) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          
          {/* Column 1: Current Rank & Met Requirements */}
          <div className="bg-well rounded-xl p-4 border border-line shadow-2xs space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                    Current Rank
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-black text-fg tracking-tight truncate">
                      {currentGroupName || "Unknown Rank"}
                    </h3>
                    {currentGroup && (
                      <span className="text-3xs font-bold px-1.5 py-0.2 rounded-md bg-accent-soft text-accent-strong ring-1 ring-focus/20">
                        Tier {currentGroup.tier}
                      </span>
                    )}
                    {currentGroup?.track && (
                      <span className="text-3xs font-semibold px-1.5 py-0.2 rounded-md bg-muted text-fg-muted">
                        {currentGroup.track}
                      </span>
                    )}
                  </div>
                  {tenureText && (
                    <p className="text-2xs text-fg-subtle font-medium">
                      {tenureText}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {currentGroup?.unlocks && currentGroup.unlocks.length > 0 && (
                    <div className="flex items-center gap-1 text-warning-fg">
                      {currentGroup.unlocks.map((u, i) => (
                        <span key={i} title={getUnlockInfo(u).title} className="inline-flex items-center">
                          <UnlockIcon unlockType={u.type} className="w-3.5 h-3.5" />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Satisfied Qualifications */}
              <div className="pt-2 border-t border-line-subtle space-y-1.5">
                <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
                  Satisfied Qualifications
                </span>
                {currentGroupReqs.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {currentGroupReqs.map((r) => (
                      <span
                        key={r.key}
                        title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-medium border bg-success-soft text-success-strong border-success-line"
                      >
                        <MetricIcon metricKey={r.key} icon={r.icon} className="w-3 h-3 shrink-0 opacity-75" />
                        <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
                      </span>
                    ))}
                  </div>
                ) : currentTypeInfo ? (
                  <p className="text-xs text-fg-muted">
                    {currentTypeInfo.note || "Purchasable rank."}
                  </p>
                ) : currentGroup && currentGroup.tier > 0 ? (
                  <p className="text-xs text-fg-subtle italic">
                    No additional criteria requirements defined.
                  </p>
                ) : (
                  <p className="text-xs text-fg-subtle italic">
                    Base membership rank.
                  </p>
                )}
              </div>
            </div>

            {/* Current Active Perks */}
            {currentGroup?.unlocks && currentGroup.unlocks.length > 0 && (
              <div className="pt-2 border-t border-line-subtle space-y-1.5">
                <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
                  Active Perks & Privileges
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {currentGroup.unlocks.map((u, i) => (
                    <UnlockPill key={i} unlock={u} definitionName={tracker.definition?.name} />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Column 2: Target Rank & Remaining Deficits */}
          <div className="relative bg-well rounded-xl p-4 border border-line shadow-2xs space-y-3 flex flex-col justify-between">
            {/* Pinned pushpin indicator */}
            {pinnedGroup && (
              <div
                style={toneStyle(RANK_COLOR)}
                className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-tone text-on-solid flex items-center justify-center shadow-xs"
                title="Pinned target goal"
              >
                <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                </svg>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
                    {pinnedGroup ? "Target Rank" : "Next Target Rank"}
                  </span>
                  {activeTargetGroup ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-black text-fg tracking-tight truncate">
                        {activeTargetGroup.name}
                      </h3>
                      <span className="text-3xs font-bold px-1.5 py-0.2 rounded-md bg-warning-soft text-warning-strong ring-1 ring-warning/20">
                        Tier {activeTargetGroup.tier}
                      </span>
                      {activeTargetGroup.track && (
                        <span className="text-3xs font-semibold px-1.5 py-0.2 rounded-md bg-muted text-fg-muted">
                          {activeTargetGroup.track}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-base font-bold text-success-fg">
                      Maximum Tier Achieved
                    </div>
                  )}
                </div>

                {/* Right Header Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* Unlocks icons */}
                  {activeTargetGroup?.unlocks && activeTargetGroup.unlocks.length > 0 && (
                    <div className="flex items-center gap-1 text-warning-fg">
                      {activeTargetGroup.unlocks.map((u, i) => (
                        <span key={i} title={getUnlockInfo(u).title} className="inline-flex items-center">
                          <UnlockIcon unlockType={u.type} className="w-3.5 h-3.5" />
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Candidate path switcher if multiple candidate paths exist at next tier and not pinned */}
                  {!pinnedGroup && candidateNextGroups.length > 1 && (
                    <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg border border-line-strong">
                      {candidateNextGroups.map((cand, idx) => (
                        <button
                          key={cand.name}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedNextIdx(idx);
                          }}
                          className={`px-2 py-0.5 text-3xs font-bold rounded-md transition-all cursor-pointer ${
                            selectedNextIdx === idx
                              ? "bg-raised text-accent-fg shadow-2xs"
                              : "text-fg-muted"
                          }`}
                          title={`View ${cand.name}`}
                        >
                          {cand.track ? cand.track.replace(/ Path$/, "") : cand.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar & ETA */}
              {activeTargetGroup && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-fg-muted font-medium">
                      {pinnedGroup ? "Progression to Target" : "Progression to Next Tier"}
                    </span>
                    <span className="font-bold text-fg">
                      {activeTargetTypeInfo && activeTargetReqs.length === 0
                        ? activeTargetTypeInfo.badge
                        : `${activeTargetProgressPct}%`}
                    </span>
                  </div>

                  <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-warning rounded-full transition-all duration-300"
                      style={{
                        width: `${
                          activeTargetTypeInfo && activeTargetReqs.length === 0
                            ? 100
                            : activeTargetProgressPct
                        }%`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-2xs text-fg-subtle">
                    <span>
                      {activeTargetTypeInfo && activeTargetReqs.length === 0
                        ? activeTargetTypeInfo.note || "Available for purchase"
                        : `${activeTargetReqs.filter((r) => r.isMet).length} of ${activeTargetReqs.length} criteria met`}
                    </span>
                    {targetEta && (
                      <span className="text-warning-fg font-semibold">
                        {targetEta}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Criteria Breakdown / Requirements */}
              {activeTargetTypeInfo && (
                <div className="pt-2 border-t border-line-subtle space-y-1">
                  <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
                    Requirements
                  </span>
                  <p className="text-xs text-fg-muted">
                    {activeTargetTypeInfo.note || "Purchasable rank."}
                  </p>
                </div>
              )}

              {activeTargetReqs.length > 0 && (
                <div className={`${activeTargetTypeInfo ? "pt-1" : "pt-2 border-t border-line-subtle"} space-y-1.5`}>
                  <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
                    Criteria Breakdown
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {activeTargetReqs.map((r) => (
                      <span
                        key={r.key}
                        title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})${!r.isMet && (r.detailedDiffText || r.diffText) ? ` • Need: ${r.detailedDiffText || r.diffText}` : ""}`}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-medium border ${
                          r.isMet
                            ? "bg-success-soft text-success-strong border-success-line"
                            : "bg-muted text-fg-muted border border-line-strong"
                        }`}
                      >
                        <MetricIcon metricKey={r.key} icon={r.icon} className="w-3 h-3 shrink-0 opacity-75" />
                        <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
                        {r.isMet && (
                          <span className="text-success-fg font-bold ml-0.5">✓</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Alternative Criteria (Any Of) */}
              {activeTargetGroup?.requirements?.any_of &&
                activeTargetGroup.requirements.any_of.length > 0 && (
                  <div className="pt-2 border-t border-dashed border-line text-xs text-fg-muted space-y-1">
                    <span className="text-3xs font-bold uppercase text-fg-subtle block">
                      Alternative Criteria (Any Of):
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {activeTargetGroup.requirements.any_of.map((anyReq, idx) => {
                        const anyItems = formatRequirementsList(
                          anyReq,
                          undefined,
                          currentStats,
                          settings.unitSystem
                        );
                        return (
                          <div key={idx} className="flex items-center gap-1.5 flex-wrap">
                            {idx > 0 && (
                              <span className="font-bold text-warning text-3xs">OR</span>
                            )}
                            {anyItems.map((ai) => (
                              <span
                                key={ai.key}
                                title={`${ai.label}: ${ai.detailedRequiredText || ai.requiredText} (Current: ${ai.detailedCurrentText || ai.currentText})`}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-medium border ${
                                  ai.isMet
                                    ? "bg-success-soft text-success-strong border-success-line"
                                    : "bg-muted text-fg-muted border border-line-strong"
                                }`}
                              >
                                <MetricIcon metricKey={ai.key} icon={ai.icon} className="w-3 h-3 shrink-0 opacity-75" />
                                <span>{ai.valueText || ai.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
                                {ai.isMet && <span className="text-success-fg font-bold ml-0.5">✓</span>}
                              </span>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {activeTargetGroup && activeTargetReqs.length === 0 && !activeTargetTypeInfo && (
                activeTargetGroup.tier > 0 ? (
                  <p className="text-xs text-fg-subtle italic">
                    No additional criteria requirements defined.
                  </p>
                ) : (
                  <p className="text-xs text-fg-subtle italic">
                    Base membership rank.
                  </p>
                )
              )}
            </div>
          </div>
        </div>

        {/* Drawer Expand Toggle Bar */}
        <div className="pt-2 flex items-center justify-between text-xs font-semibold text-fg-muted group-hover/toggle:text-accent-fg transition-colors border-t border-line">
          <div className="flex items-center gap-2">
            <span>{isExpanded ? "Collapse Progression Roadmap" : `View Full Progression Roadmap (${groups.length} Tiers)`}</span>
          </div>

          <div className="p-0.5 text-fg-subtle group-hover/toggle:text-accent-fg transition-colors">
            <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} strokeWidth={2.5} />
          </div>
        </div>
      </div>

      {/* Expandable Full Roadmap Drawer */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-350 ease-out cursor-default ${
          isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
        }`}
      >
          <div className="overflow-hidden">
            <ProgressionRoadmapDrawer
              progression={groups}
              currentGroupName={currentGroupName}
              currentStats={currentStats}
              targets={targets}
              onSetTarget={(ref) => setTarget(ref)}
              onRemoveTarget={(id) => removeTarget(id)}
              milestones={tracker.definition?.milestones}
              definitionName={tracker.definition?.name}
            />
          </div>
        </div>

      </div>
    </section>
  );
}
