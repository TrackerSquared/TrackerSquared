/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useMemo, useEffect, useRef, Fragment } from "react";
import type { GroupProgression, Milestone, Target } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { formatRequirementsList, getUnlockInfo, type FormattedRequirement } from "../../utils/benefitRegistry";
import { getGroupTypeInfo } from "../../utils/groupUtils";
import { MilestoneRibbon } from "./MilestoneRibbon";
import { MetricIcon, UnlockIcon } from "./ProgressionIcons";
import { UnlockPill } from "./UnlockPill";

interface ProgressionRoadmapDrawerProps {
  progression: GroupProgression[];
  currentGroupName?: string | null;
  currentStats: {
    upload?: number | null;
    download?: number | null;
    seedsize?: number | null;
    ratio?: number | null;
    accountAgeSeconds?: number | null;
    avgSeedtimeSeconds?: number | null;
    uploads?: number | null;
    bonusPoints?: number | null;
    customMetrics?: Record<string, unknown>;
  };
  targets?: Target[];
  onSetTarget?: (targetRef: string) => void;
  onRemoveTarget?: (targetId: number) => void;
  milestones?: Milestone[];
  // The tracker's definition name, so perks can link to its Pathways page.
  definitionName?: string;
}

// Conveyor belt geometric metrics for smooth vertical sliding animation
const CONVEYOR_ITEM_HEIGHT = 88; // px: comfortable card height
const CONVEYOR_GAP = 8; // px: connector line spacing
const CONVEYOR_STEP = CONVEYOR_ITEM_HEIGHT + CONVEYOR_GAP; // 96px
const CONVEYOR_VISIBLE_COUNT = 5; // strictly 2 above, 1 center, 2 below
const CONVEYOR_VIEWPORT_HEIGHT =
  CONVEYOR_VISIBLE_COUNT * CONVEYOR_ITEM_HEIGHT + (CONVEYOR_VISIBLE_COUNT - 1) * CONVEYOR_GAP; // 472px

export function ProgressionRoadmapDrawer({
  progression,
  currentGroupName,
  currentStats,
  targets,
  onSetTarget,
  onRemoveTarget,
  milestones,
  definitionName,
}: ProgressionRoadmapDrawerProps) {
  const { settings } = useSettings();

  // Identify all tracks
  const availableTracks = useMemo(() => {
    const tracksSet = new Set<string>();
    for (const g of progression) {
      if (g.track) tracksSet.add(g.track);
    }
    return Array.from(tracksSet);
  }, [progression]);

  const hasMultipleTracks = availableTracks.length > 1;

  // Current active group object
  const currentGroup = useMemo(() => {
    if (!currentGroupName) return null;
    return progression.find((g) => g.name === currentGroupName) || null;
  }, [progression, currentGroupName]);

  // Identify user's current track if they are in a branched group
  const userCurrentTrack = useMemo(() => {
    return currentGroup?.track || null;
  }, [currentGroup]);

  // Helper to determine if a tier has already been unlocked
  const isGroupUnlocked = useMemo(() => {
    return (group: GroupProgression) => {
      if (group.name === currentGroupName) return false;
      if (getGroupTypeInfo(group)?.isSpecial) return false;
      if (group.is_met) return true;
      if (currentGroup && group.tier < currentGroup.tier) return true;
      return false;
    };
  }, [currentGroupName, currentGroup]);

  // Helper to determine the "next rank" starting target
  const getNextRankName = useMemo(() => {
    return (tiersList: GroupProgression[]) => {
      if (tiersList.length === 0) return null;
      if (currentGroupName) {
        const idx = tiersList.findIndex((g) => g.name === currentGroupName);
        if (idx >= 0 && idx + 1 < tiersList.length) {
          return tiersList[idx + 1].name;
        }
        if (idx >= 0) {
          return tiersList[idx].name; // already at max rank
        }
        // If current rank is not in this track's list, find the first upcoming locked rank
        const firstLocked = tiersList.find((g) => !isGroupUnlocked(g) && g.name !== currentGroupName);
        if (firstLocked) {
          return firstLocked.name;
        }
      }
      const firstTarget = tiersList.find((g) => !isGroupUnlocked(g)) || tiersList.find((g) => g.tier > 0) || tiersList[0];
      return firstTarget?.name || null;
    };
  }, [currentGroupName, isGroupUnlocked]);

  // Auto-selection rule:
  // "the auto select should be the next rank unless a rank is targeted then it should automatically show that rank"
  const getAutoSelectRank = useMemo(() => {
    if (progression.length === 0) {
      return { rankName: null, track: null };
    }

    // 1. Check if any rank is targeted
    const groupTarget = targets?.find((t) => t.target_type === "user_group");
    if (groupTarget) {
      const targetedGroup = progression.find((g) => g.name === groupTarget.target_ref);
      if (targetedGroup) {
        return {
          rankName: targetedGroup.name,
          track: targetedGroup.track || userCurrentTrack || (availableTracks.length > 0 ? availableTracks[0] : null),
        };
      }
    }

    // 2. Otherwise, auto-select the NEXT rank along active/current track
    const activeTrack = userCurrentTrack || (availableTracks.length > 0 ? availableTracks[0] : null);
    const common = progression.filter((g) => !g.track);
    const trackTiers = activeTrack ? progression.filter((g) => g.track === activeTrack) : [];
    const relevantTiers = trackTiers.length > 0 ? [...common, ...trackTiers] : progression;
    const nextRankName = getNextRankName(relevantTiers);
    const nextGroup = progression.find((g) => g.name === nextRankName);

    return {
      rankName: nextRankName,
      track: nextGroup?.track || activeTrack,
    };
  }, [progression, targets, userCurrentTrack, availableTracks, getNextRankName]);

  // Track focus state (when multiple tracks exist)
  const [focusedTrack, setFocusedTrack] = useState<string | null>(() => getAutoSelectRank.track);

  // Selected node state for the Inspector Card
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(() => getAutoSelectRank.rankName);

  // Sync auto-selection when targets prop loads/changes or when target is set/removed
  const currentTargetRef = targets?.find((t) => t.target_type === "user_group")?.target_ref || null;
  const prevTargetRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (currentTargetRef !== prevTargetRef.current) {
      if (currentTargetRef) {
        const targetedGroup = progression.find((g) => g.name === currentTargetRef);
        if (targetedGroup) {
          setSelectedGroupName(targetedGroup.name);
          if (targetedGroup.track) {
            setFocusedTrack(targetedGroup.track);
          } else if (hasMultipleTracks && !focusedTrack) {
            setFocusedTrack(userCurrentTrack || availableTracks[0] || null);
          }
        }
      } else if (prevTargetRef.current !== undefined) {
        // If target was removed, fall back to next rank
        if (getAutoSelectRank.rankName) {
          setSelectedGroupName(getAutoSelectRank.rankName);
          if (getAutoSelectRank.track) {
            setFocusedTrack(getAutoSelectRank.track);
          }
        }
      }
      prevTargetRef.current = currentTargetRef;
    }
  }, [currentTargetRef, progression, getAutoSelectRank, hasMultipleTracks, userCurrentTrack, availableTracks, focusedTrack]);

  // Initial progression arrival sync (if progression loaded after initial render)
  const hasInitializedProgRef = useRef(false);
  useEffect(() => {
    if (!hasInitializedProgRef.current && progression.length > 0) {
      hasInitializedProgRef.current = true;
      if (!selectedGroupName && getAutoSelectRank.rankName) {
        setSelectedGroupName(getAutoSelectRank.rankName);
        if (getAutoSelectRank.track) {
          setFocusedTrack(getAutoSelectRank.track);
        }
      }
    }
  }, [progression, getAutoSelectRank, selectedGroupName]);

  // Separate common trunk vs branched tracks
  const { commonTrunk, trackColumns } = useMemo(() => {
    if (availableTracks.length === 0) {
      return {
        commonTrunk: progression,
        trackColumns: {} as Record<string, GroupProgression[]>,
      };
    }

    const common: GroupProgression[] = [];
    const columns: Record<string, GroupProgression[]> = {};

    for (const t of availableTracks) {
      columns[t] = [];
    }

    for (const g of progression) {
      if (!g.track) {
        common.push(g);
      } else {
        if (columns[g.track]) {
          columns[g.track].push(g);
        }
      }
    }

    return {
      commonTrunk: common,
      trackColumns: columns,
    };
  }, [progression, availableTracks]);

  // Partition common trunk into completed vs active/upcoming
  const { completedTrunk, activeTrunk } = useMemo(() => {
    const completed: GroupProgression[] = [];
    const active: GroupProgression[] = [];
    for (const g of commonTrunk) {
      if (isGroupUnlocked(g)) {
        completed.push(g);
      } else {
        active.push(g);
      }
    }
    return { completedTrunk: completed, activeTrunk: active };
  }, [commonTrunk, isGroupUnlocked]);

  // Active track to display in side-by-side focused mode
  const sideBySideTrack = hasMultipleTracks
    ? focusedTrack
    : availableTracks.length > 0
    ? availableTracks[0]
    : null;

  // Complete sequential list of ranks for the focused path (conveyor belt items)
  const fullPathTiers = useMemo(() => {
    if (availableTracks.length === 0) {
      return progression;
    }
    const common = progression.filter((g) => !g.track);
    const trackTiers = sideBySideTrack ? progression.filter((g) => g.track === sideBySideTrack) : [];
    return [...common, ...trackTiers];
  }, [progression, availableTracks, sideBySideTrack]);

  // Center index in the conveyor belt (starts on targeted rank or next rank)
  const centerIndex = useMemo(() => {
    if (!selectedGroupName || fullPathTiers.length === 0) {
      // Prioritize targeted group if present in this path
      const groupTarget = targets?.find((t) => t.target_type === "user_group");
      if (groupTarget) {
        const tIdx = fullPathTiers.findIndex((g) => g.name === groupTarget.target_ref);
        if (tIdx >= 0) return tIdx;
      }
      const nextName = getNextRankName(fullPathTiers);
      if (nextName) {
        const idx = fullPathTiers.findIndex((g) => g.name === nextName);
        if (idx >= 0) return idx;
      }
      return 0;
    }
    const idx = fullPathTiers.findIndex((g) => g.name === selectedGroupName);
    return idx >= 0 ? idx : 0;
  }, [selectedGroupName, fullPathTiers, targets, getNextRankName]);

  // Active selected node for the Inspector Card
  const effectiveSelectedGroup = useMemo(() => {
    if (fullPathTiers.length === 0) return null;
    return fullPathTiers[centerIndex] || fullPathTiers[0];
  }, [fullPathTiers, centerIndex]);

  // Pre-format requirements for each group to display rich info on node tiles
  const nodeReqsMap = useMemo(() => {
    const map = new Map<string, FormattedRequirement[]>();
    for (const g of progression) {
      map.set(
        g.name,
        formatRequirementsList(
          g.requirements || {},
          g.progression,
          currentStats,
          settings.unitSystem
        )
      );
    }
    return map;
  }, [progression, currentStats, settings.unitSystem]);



  // Conveyor Belt Navigation: Move Up (earlier rank)
  const handleMoveUp = () => {
    if (centerIndex > 0) {
      setSelectedGroupName(fullPathTiers[centerIndex - 1].name);
    }
  };

  // Conveyor Belt Navigation: Move Down (next rank)
  const handleMoveDown = () => {
    if (centerIndex < fullPathTiers.length - 1) {
      setSelectedGroupName(fullPathTiers[centerIndex + 1].name);
    }
  };

  // Focus a specific track and initialize to its target (if set on this track) or next rank
  const handleFocusTrack = (trackName: string) => {
    setFocusedTrack(trackName);
    const common = progression.filter((g) => !g.track);
    const trackTiers = progression.filter((g) => g.track === trackName);
    const full = [...common, ...trackTiers];
    const targetOnThisTrack = targets?.find(
      (t) => t.target_type === "user_group" && full.some((g) => g.name === t.target_ref)
    );
    if (targetOnThisTrack) {
      setSelectedGroupName(targetOnThisTrack.target_ref);
    } else {
      const nextRank = getNextRankName(full);
      setSelectedGroupName(nextRank);
    }
  };

  // Node click handler: if multiple tracks, focus that track and center on clicked node
  const handleNodeClick = (group: GroupProgression) => {
    setSelectedGroupName(group.name);
    if (hasMultipleTracks) {
      if (group.track) {
        setFocusedTrack(group.track);
      } else {
        setFocusedTrack(userCurrentTrack || availableTracks[0] || null);
      }
    }
  };

  // Re-show all tracks and close detail view with smooth exit animation
  const handleShowAllTracks = () => {
    if (isClosingDetail) return;
    setIsClosingDetail(true);
    setTimeout(() => {
      setFocusedTrack(null);
      setSelectedGroupName(null);
      setIsClosingDetail(false);
    }, 300);
  };

  // Collapsible completed trunk state for all-tracks view
  const [isTrunkUnfolded, setIsTrunkUnfolded] = useState<boolean>(false);

  // Detail view is open if:
  // 1. Single track / linear progression (always open side-by-side next to card)
  // 2. Multi-track and a track/node has been selected
  const isDetailOpen = hasMultipleTracks ? Boolean(focusedTrack && effectiveSelectedGroup) : true;
  const [isClosingDetail, setIsClosingDetail] = useState(false);

  // Card swiping state machine for Up / Down transitions
  const [displayedGroup, setDisplayedGroup] = useState<GroupProgression | null>(effectiveSelectedGroup);
  const [outgoingGroup, setOutgoingGroup] = useState<GroupProgression | null>(null);
  const [swipeDirection, setSwipeDirection] = useState<"up" | "down" | "fade">("fade");
  const prevGroupRef = useRef<GroupProgression | null>(effectiveSelectedGroup);
  const prevIndexRef = useRef<number>(centerIndex);
  const prevTrackRef = useRef<string | null>(sideBySideTrack);
  const swipeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!effectiveSelectedGroup) return;

    if (prevGroupRef.current?.name !== effectiveSelectedGroup.name) {
      const isTrackChange = prevTrackRef.current !== sideBySideTrack;
      prevTrackRef.current = sideBySideTrack;

      let dir: "up" | "down" | "fade" = "fade";
      if (!isTrackChange && prevGroupRef.current) {
        if (centerIndex > prevIndexRef.current) {
          dir = "down"; // moved down conveyor belt -> outgoing swipes up, incoming enters from below
        } else if (centerIndex < prevIndexRef.current) {
          dir = "up"; // moved up conveyor belt -> outgoing swipes down, incoming enters from above
        }
      }

      setSwipeDirection(dir);
      setOutgoingGroup(prevGroupRef.current);
      setDisplayedGroup(effectiveSelectedGroup);

      prevGroupRef.current = effectiveSelectedGroup;
      prevIndexRef.current = centerIndex;

      if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
      swipeTimeoutRef.current = setTimeout(() => {
        setOutgoingGroup(null);
      }, 350);
    } else {
      // Group name didn't change (e.g. stats updated or target pinned), keep displayedGroup in sync
      setDisplayedGroup(effectiveSelectedGroup);
    }
  }, [effectiveSelectedGroup, centerIndex, sideBySideTrack]);

  // Clean up swipe timer on unmount
  useEffect(() => {
    return () => {
      if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
    };
  }, []);



  // Render a Conveyor Belt Node card with fixed 88px height (comfortable, spacious, not squished)
  const renderConveyorNode = (group: GroupProgression, offset: number) => {
    const isCenter = offset === 0;
    const isImmediate = Math.abs(offset) === 1;
    const isTwoAway = Math.abs(offset) === 2;
    const isCurrent = group.name === currentGroupName;
    const isMet = isGroupUnlocked(group);
    const isPinned = targets?.some(
      (t) => t.target_type === "user_group" && t.target_ref === group.name
    );
    const reqs = nodeReqsMap.get(group.name) || [];

    return (
      <button
        key={group.name}
        type="button"
        onClick={() => setSelectedGroupName(group.name)}
        className={`relative w-full max-w-[380px] h-[88px] min-h-[88px] max-h-[88px] px-3.5 py-2.5 rounded-xl text-left border flex flex-col justify-between transition-all duration-300 cursor-pointer select-none ${
          isCenter
            ? "ring-2 ring-blue-500 dark:ring-blue-400 shadow-sm z-10 opacity-100 bg-white dark:bg-slate-900"
            : isImmediate
            ? "opacity-80 hover:opacity-100 shadow-2xs bg-white/90 dark:bg-slate-900/90"
            : isTwoAway
            ? "opacity-45 hover:opacity-75 shadow-2xs bg-white/70 dark:bg-slate-900/70"
            : "opacity-0 pointer-events-none"
        } ${
          isCurrent
            ? "border-emerald-400 dark:border-emerald-600 bg-blue-50/50 dark:bg-blue-950/40"
            : isMet
            ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30"
            : "border-slate-200 dark:border-slate-800"
        }`}
        title={`Click to inspect ${group.name} (Tier ${group.tier})`}
      >
        {/* Pinned pushpin indicator */}
        {isPinned && (
          <div className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
            </svg>
          </div>
        )}

        {/* Top line: Tier, Name, Status */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-5 h-5 rounded-md text-[10px] font-black flex items-center justify-center shrink-0 ${
                isCurrent
                  ? "bg-blue-600 text-white shadow-2xs"
                  : isMet
                  ? "bg-emerald-500 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
              }`}
            >
              {isMet ? "✓" : group.tier}
            </span>
            <span className={`text-xs font-bold truncate ${isCenter ? "text-slate-900 dark:text-slate-100" : "text-slate-700 dark:text-slate-300"}`}>
              {group.name}
            </span>
            {isCurrent && (
              <span className="px-1.5 py-0.2 rounded-md text-[9px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 ring-1 ring-blue-500/20 shrink-0">
                Current
              </span>
            )}
          </div>

          {/* Top Right: Unlocks icons + Status */}
          <div className="flex items-center gap-1.5 shrink-0">
            {group.unlocks && group.unlocks.length > 0 && (
              <div className="flex items-center gap-1 text-amber-500 dark:text-amber-400">
                {group.unlocks.map((u, i) => (
                  <span key={i} title={getUnlockInfo(u).title} className="inline-flex items-center">
                    <UnlockIcon unlockType={u.type} className="w-3.5 h-3.5" />
                  </span>
                ))}
              </div>
            )}
            {(isMet || isCurrent) && (
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                ✓
              </span>
            )}
          </div>
        </div>

        {/* Bottom line: Requirements Chips with Icons */}
        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden text-[10px]">
          {reqs.length > 0 ? (
            <>
              {reqs.slice(0, 4).map((r) => (
                <span
                  key={r.key}
                  title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})`}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded truncate font-medium ${
                    r.isMet
                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
                  <span className="truncate">{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
                </span>
              ))}
              {reqs.length > 4 && (
                <span className="text-[9px] text-slate-400 shrink-0">
                  +{reqs.length - 4}
                </span>
              )}
            </>
          ) : getGroupTypeInfo(group) ? (
            <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {getGroupTypeInfo(group)?.note || getGroupTypeInfo(group)?.title}
            </span>
          ) : group.tier > 0 ? (
            <span className="text-[10px] text-slate-400 italic">Special rank</span>
          ) : (
            <span className="text-[10px] text-slate-400 italic">Base rank</span>
          )}
        </div>
      </button>
    );
  };

  // Render a standard node in all-tracks view
  const renderAllTracksNode = (group: GroupProgression) => {
    const isCurrent = group.name === currentGroupName;
    const isMet = group.is_met;
    const isPinned = targets?.some(
      (t) => t.target_type === "user_group" && t.target_ref === group.name
    );
    const reqs = nodeReqsMap.get(group.name) || [];
    const typeInfo = getGroupTypeInfo(group);

    return (
      <button
        key={`${group.name}-${group.tier}`}
        type="button"
        onClick={() => handleNodeClick(group)}
        className={`relative w-full max-w-[390px] p-3 rounded-xl text-left border transition-all duration-200 cursor-pointer select-none hover:scale-[1.01] hover:shadow-2xs ${
          isCurrent
            ? "bg-blue-50/60 dark:bg-blue-950/40 border-emerald-400 dark:border-emerald-600 text-slate-900 dark:text-slate-100"
            : isMet
            ? "bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
        }`}
      >
        {isPinned && (
          <div className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
            </svg>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-5 h-5 rounded-md text-[10px] font-black flex items-center justify-center shrink-0 ${
                isCurrent
                  ? "bg-blue-600 text-white shadow-2xs"
                  : isMet
                  ? "bg-emerald-500 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
              }`}
            >
              {isMet ? "✓" : group.tier}
            </span>
            <span className="text-xs font-bold truncate">{group.name}</span>
            {isCurrent && (
              <span className="px-1.5 py-0.2 rounded-md text-[9px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 ring-1 ring-blue-500/20 shrink-0">
                Current
              </span>
            )}
          </div>

          {/* Top Right: Unlocks icons + Status */}
          <div className="flex items-center gap-1.5 shrink-0">
            {group.unlocks && group.unlocks.length > 0 && (
              <div className="flex items-center gap-1 text-amber-500 dark:text-amber-400">
                {group.unlocks.map((u, i) => (
                  <span key={i} title={getUnlockInfo(u).title} className="inline-flex items-center">
                    <UnlockIcon unlockType={u.type} className="w-3.5 h-3.5" />
                  </span>
                ))}
              </div>
            )}
            {(isMet || isCurrent) && (
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                ✓
              </span>
            )}
          </div>
        </div>

        {reqs.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
            {reqs.slice(0, 4).map((r) => (
              <span
                key={r.key}
                title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})`}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium ${
                  r.isMet
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/50 dark:border-emerald-800/40"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/40"
                }`}
              >
                <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
                <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
              </span>
            ))}
            {reqs.length > 4 && (
              <span className="text-[9px] text-slate-400 self-center">
                +{reqs.length - 4}
              </span>
            )}
          </div>
        ) : typeInfo ? (
          <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 block truncate">
            {typeInfo.note || typeInfo.title}
          </span>
        ) : group.tier > 0 ? (
          <span className="text-[10px] text-slate-400 dark:text-slate-500 italic mt-1 block">
            Special rank
          </span>
        ) : (
          <span className="text-[10px] text-slate-400 dark:text-slate-500 italic mt-1 block">
            Base rank
          </span>
        )}
      </button>
    );
  };

  // Render inner content for the Inspector Card
  const renderInspectorContent = (group: GroupProgression) => {
    const isSelectedCurrent = group.name === currentGroupName;
    const isSelectedMet = isGroupUnlocked(group);
    const reqItems = nodeReqsMap.get(group.name) || [];
    const typeInfo = getGroupTypeInfo(group);
    const pinnedTarget = targets?.find(
      (t) => t.target_type === "user_group" && t.target_ref === group.name
    );

    return (
      <>
        {/* Header Row */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
                {group.name}
              </span>
              {isSelectedCurrent && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 ring-1 ring-blue-500/20 shrink-0">
                  Current
                </span>
              )}
              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                Tier {group.tier}
              </span>
              {group.track && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                  {group.track}
                </span>
              )}
              {isSelectedMet && !isSelectedCurrent && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                  ✓ Unlocked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {isSelectedCurrent
                ? "You currently satisfy all criteria and hold active permissions for this rank."
                : isSelectedMet
                ? "Previously completed career milestone."
                : typeInfo
                ? typeInfo.note || "Purchasable rank."
                : "Upcoming career rank. Review requirements below to progress."}
            </p>
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {!isSelectedMet && (
              <div>
                {pinnedTarget ? (
                  <button
                    type="button"
                    onClick={() => onRemoveTarget?.(pinnedTarget.id)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 transition-colors cursor-pointer"
                    title="Pinned target (click to unpin)"
                    aria-label="Pinned target (click to unpin)"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSetTarget?.(group.name)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/50 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                    title="Set as target goal"
                    aria-label="Set as target goal"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="12" y1="17" x2="12" y2="22" />
                      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                    </svg>
                  </button>
                )}
              </div>
            )}

            {/* If multi-track mode, close button */}
            {hasMultipleTracks && (
              <button
                type="button"
                onClick={handleShowAllTracks}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60 transition-colors cursor-pointer"
                title="Close details and show all tracks"
              >
                <svg className="w-4 h-4 fill-none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Requirements Section (Natural content height, zero scrolling) */}
        <div className="space-y-3 flex-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Required Criteria
            </span>
            {reqItems.length > 0 && (
              <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
                {(isSelectedMet ? reqItems.length : reqItems.filter((i) => i.isMet).length)} of {reqItems.length} criteria satisfied
              </span>
            )}
          </div>

          {typeInfo && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {typeInfo.note || "Purchasable rank."}
            </p>
          )}

          {reqItems.length > 0 ? (
            <div className="space-y-2">
              {reqItems.map((item) => {
                const isRowMet = isSelectedMet || item.isMet;
                const pct = isRowMet ? 100 : Math.min(100, Math.max(0, item.progressPct));

                return (
                  <div
                    key={item.key}
                    className={`px-4 py-2.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                      isRowMet
                        ? "bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40"
                        : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800"
                    }`}
                  >
                    {/* Left: Indicator + Metric Name + Target */}
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0 ${
                          isRowMet
                            ? "bg-emerald-500 text-white shadow-2xs"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {isRowMet ? "✓" : <MetricIcon metricKey={item.key} className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 dark:text-slate-200 text-xs sm:text-sm truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500" title={item.detailedRequiredText}>
                          Required: <strong className="font-semibold text-slate-600 dark:text-slate-300">{item.requiredText}</strong>
                        </div>
                      </div>
                    </div>

                    {/* Right: Progress bar with current value subtext */}
                    <div
                      className="flex flex-col items-end gap-1 shrink-0 ml-4"
                      title={`${item.detailedCurrentText || item.currentText} of ${item.detailedRequiredText || item.requiredText}${!isRowMet && (item.detailedDiffText || item.diffText) ? ` (${item.detailedDiffText || item.diffText})` : ""}`}
                    >
                      <div className="w-28 sm:w-40 md:w-48 bg-slate-200 dark:bg-slate-700/80 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isRowMet ? "bg-emerald-500" : "bg-blue-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div
                        className="text-[11px] text-slate-400 dark:text-slate-500 font-medium"
                        title={item.detailedCurrentText ? `Current: ${item.detailedCurrentText}` : `Current: ${item.currentText}`}
                      >
                        {isRowMet ? "Current: " : "Remaining: "}
                        <strong
                          className={`font-semibold ${
                            isRowMet
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {isRowMet ? item.currentText : (item.remainingText || item.currentText)}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !typeInfo ? (
            group.tier > 0 ? (
              <div className="p-6 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800 text-center space-y-1.5 my-auto">
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  No Statistical Criteria
                </div>
                <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                  No specific statistical prerequisites are required for this rank.
                </p>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800 text-center space-y-1.5 my-auto">
                <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-2 font-bold">
                  ✓
                </div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  Base Membership Rank
                </div>
                <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                  This is the foundational entry rank. All members begin here without statistical prerequisites.
                </p>
              </div>
            )
          ) : null}

          {/* anyOf alternatives */}
          {group.requirements?.any_of &&
            group.requirements.any_of.length > 0 && (
              <div className="pt-3 border-t border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <span className="text-[11px] font-bold uppercase text-slate-400">
                  Alternative Criteria (Any Of):
                </span>
                <div className="space-y-1.5 pl-2.5 border-l-2 border-slate-200 dark:border-slate-700">
                  {group.requirements.any_of.map((anyReq, idx) => {
                    const anyItems = formatRequirementsList(
                      anyReq,
                      undefined,
                      currentStats,
                      settings.unitSystem
                    );
                    return (
                      <div key={idx} className="flex items-center gap-2 flex-wrap">
                        {idx > 0 && (
                          <span className="font-bold text-amber-500 text-[10px]">OR</span>
                        )}
                        {anyItems.map((ai) => (
                          <span
                            key={ai.key}
                            className={`font-medium px-2 py-0.5 rounded text-xs ${
                              ai.isMet
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {ai.label} &gt;= {ai.requiredText} {ai.isMet ? "✓" : `(${ai.currentText})`}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
        </div>

        {/* Perks & Privileges (Compact pills without subtext) */}
        {group.unlocks && group.unlocks.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5 shrink-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
              Perks & Privileges
            </span>
            <div className="flex flex-wrap gap-1.5">
              {group.unlocks.map((u, i) => (
                <UnlockPill key={i} unlock={u} definitionName={definitionName} size="sm" />
              ))}
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="pt-3 border-t border-slate-200/60 dark:border-slate-700/50 space-y-4">
      
      {/* Header Bar */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
            Career Progression Tree
          </h3>
        </div>
      </div>

      {/* --- DETAIL VIEW: Conveyor Belt on Left, Swiping Inspector Card on Right --- */}
      {isDetailOpen || isClosingDetail ? (
        <div className="flex flex-col lg:flex-row items-stretch gap-6 pt-1 w-full min-h-[550px] overflow-hidden">
          
          {/* Left Column: Conveyor Belt (glides left on open, slides back on close) */}
          <div
            className={`w-full lg:w-[380px] xl:w-[420px] shrink-0 min-h-[550px] flex flex-col justify-between items-center px-2 ${
              isClosingDetail ? "animate-path-slide-back" : "animate-path-slide-left"
            }`}
          >
            {/* If multi-track mode, navigation bar with "All Tracks" button and quick track switcher */}
            {hasMultipleTracks ? (
              <div className="w-full flex items-center justify-between gap-2 pb-2 mb-1 border-b border-slate-200/70 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={handleShowAllTracks}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                  </svg>
                  <span>All Tracks</span>
                </button>

                {/* Track Switcher */}
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                  {availableTracks.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleFocusTrack(t)}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                        focusedTrack === t
                          ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      }`}
                    >
                      {t.replace(/ Path$/, "")}
                    </button>
                  ))}
                </div>
              </div>
            ) : sideBySideTrack ? (
              <div className="flex items-center justify-center gap-1.5 pb-2 shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    userCurrentTrack === sideBySideTrack ? "bg-blue-500" : "bg-slate-400"
                  }`}
                />
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  {sideBySideTrack}
                </h4>
              </div>
            ) : null}

            {/* UP ICON BUTTON */}
            <div className="flex flex-col items-center w-full shrink-0">
              <button
                type="button"
                disabled={centerIndex === 0}
                onClick={handleMoveUp}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                  centerIndex === 0
                    ? "text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-30"
                    : "text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer select-none"
                }`}
                aria-label="Previous rank"
                title={centerIndex > 0 ? `Move up to ${fullPathTiers[centerIndex - 1]?.name}` : "At earliest rank"}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
                </svg>
              </button>
              <div className="w-0.5 flex-1 min-h-[8px] bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Viewport for Vertical Conveyor Belt (5 visible cards, strictly 2 up and 2 down around center) */}
            <div
              className="w-full relative overflow-hidden flex justify-center px-3"
              style={{ height: `${CONVEYOR_VIEWPORT_HEIGHT}px` }}
            >
              <div
                className="flex flex-col items-center transition-transform duration-300 ease-out will-change-transform w-full"
                style={{
                  transform: `translateY(${(2 - centerIndex) * CONVEYOR_STEP}px)`,
                }}
              >
                {fullPathTiers.map((group, idx) => {
                  const offset = idx - centerIndex;
                  return (
                    <div
                      key={group.name}
                      className="flex flex-col items-center shrink-0 w-full"
                      style={{ height: `${CONVEYOR_STEP}px` }}
                    >
                      <div className="w-full flex justify-center">
                        {renderConveyorNode(group, offset)}
                      </div>
                      <div
                        className={`w-0.5 shrink-0 transition-colors duration-200 ${
                          idx < fullPathTiers.length - 1
                            ? "bg-slate-300 dark:bg-slate-700"
                            : "bg-transparent"
                        }`}
                        style={{ height: `${CONVEYOR_GAP}px` }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DOWN ICON BUTTON */}
            <div className="flex flex-col items-center w-full shrink-0">
              <div className="w-0.5 flex-1 min-h-[8px] bg-slate-300 dark:bg-slate-700" />
              <button
                type="button"
                disabled={centerIndex >= fullPathTiers.length - 1}
                onClick={handleMoveDown}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                  centerIndex >= fullPathTiers.length - 1
                    ? "text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-30"
                    : "text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer select-none"
                }`}
                aria-label="Next rank"
                title={
                  centerIndex < fullPathTiers.length - 1
                    ? `Move down to ${fullPathTiers[centerIndex + 1]?.name}`
                    : "At highest rank"
                }
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>

              {/* Conveyor Belt Reel Position Indicator */}
              <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 pt-1">
                Rank {centerIndex + 1} of {fullPathTiers.length}
              </span>
            </div>

          </div>

          {/* Right Column: Entire card spawns out at once from right, and handles card-swiping on rank changes */}
          <div
            className={`w-full lg:flex-1 min-w-0 relative overflow-hidden h-full min-h-[550px] ${
              isClosingDetail ? "animate-card-exit-right" : "animate-card-spawn-right"
            }`}
          >
            {/* Outgoing card during swipe transition */}
            {outgoingGroup && (
              <div
                key={`outgoing-${outgoingGroup.name}-${outgoingGroup.tier}`}
                className={`absolute inset-0 z-10 pointer-events-none ${
                  swipeDirection === "down"
                    ? "animate-card-swipe-out-up"
                    : swipeDirection === "up"
                    ? "animate-card-swipe-out-down"
                    : "opacity-0 transition-opacity duration-200"
                }`}
              >
                <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs h-full min-h-[550px] flex flex-col justify-start space-y-5 overflow-hidden">
                  {renderInspectorContent(outgoingGroup)}
                </div>
              </div>
            )}

            {/* Incoming / Active card */}
            {displayedGroup && (
              <div
                key={`displayed-${displayedGroup.name}-${displayedGroup.tier}`}
                className={`w-full h-full z-20 ${
                  outgoingGroup
                    ? swipeDirection === "down"
                      ? "animate-card-swipe-in-up"
                      : swipeDirection === "up"
                      ? "animate-card-swipe-in-down"
                      : "animate-fade-content"
                    : ""
                }`}
              >
                <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs h-full min-h-[550px] flex flex-col justify-start space-y-5 overflow-hidden">
                  {renderInspectorContent(displayedGroup)}
                </div>
              </div>
            )}
          </div>

        </div>
      ) : (
        /* --- ALL TRACKS OVERVIEW: Perfectly centered tree --- */
        <div className="pt-2 flex flex-col items-center animate-fade-in-scale space-y-6 w-full">
          {/* Tree Spine Container (Dead-centered across drawer) */}
          <div className="flex flex-col items-center w-full max-w-4xl">
            
            {/* Collapsible Completed Trunk */}
            {completedTrunk.length > 0 && (
              <div className="flex flex-col items-center">
                {!isTrunkUnfolded ? (
                  <button
                    type="button"
                    onClick={() => setIsTrunkUnfolded(true)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition-colors shadow-2xs flex items-center gap-2 cursor-pointer select-none"
                    title="Click to unfold individual completed ranks"
                  >
                    <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">
                      ✓
                    </span>
                    <span>{completedTrunk.length} Completed Ranks</span>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>
                ) : (
                  <div className="flex flex-col items-center space-y-0 w-full">
                    <div
                      className="pb-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 cursor-pointer"
                      onClick={() => setIsTrunkUnfolded(false)}
                    >
                      <span>Fold Completed Ranks</span>
                      <svg className="w-3 h-3 rotate-180" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                      </svg>
                    </div>
                    {completedTrunk.map((tier, idx) => (
                      <Fragment key={tier.name}>
                        {idx > 0 && <div className="w-0.5 h-4 bg-emerald-400 dark:bg-emerald-600" />}
                        {renderAllTracksNode(tier)}
                      </Fragment>
                    ))}
                  </div>
                )}

                <div className="w-0.5 h-5 bg-slate-300 dark:bg-slate-700" />
              </div>
            )}

            {/* Active Trunk Nodes */}
            {activeTrunk.length > 0 && (
              <div className="flex flex-col items-center space-y-0 w-full">
                {activeTrunk.map((tier, idx) => (
                  <Fragment key={tier.name}>
                    {idx > 0 && <div className="w-0.5 h-5 bg-slate-300 dark:bg-slate-700" />}
                    {renderAllTracksNode(tier)}
                  </Fragment>
                ))}

                {availableTracks.length > 1 && (
                  <div className="w-0.5 h-5 bg-slate-300 dark:bg-slate-700" />
                )}
              </div>
            )}

            {/* SVG Branching Connector & Parallel Track Columns */}
            {availableTracks.length > 1 && (
              <div className="w-full pt-1">
                {/* Responsive SVG Branching Fork Connector */}
                <div className="w-full h-8 flex items-center justify-center">
                  <svg className="w-full max-w-2xl h-8 overflow-visible" xmlns="http://www.w3.org/2000/svg">
                    <line
                      x1="50%"
                      y1="0"
                      x2="50%"
                      y2="14"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-slate-300 dark:text-slate-700"
                    />
                    <line
                      x1={`${(1 / (2 * availableTracks.length)) * 100}%`}
                      y1="14"
                      x2={`${((2 * availableTracks.length - 1) / (2 * availableTracks.length)) * 100}%`}
                      y2="14"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-slate-300 dark:text-slate-700"
                    />
                    {availableTracks.map((_, i) => {
                      const xPct = `${((2 * i + 1) / (2 * availableTracks.length)) * 100}%`;
                      return (
                        <line
                          key={i}
                          x1={xPct}
                          y1="14"
                          x2={xPct}
                          y2="32"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="text-slate-300 dark:text-slate-700"
                        />
                      );
                    })}
                  </svg>
                </div>

                {/* Parallel Track Columns Grid */}
                <div
                  className="grid gap-8 pt-2"
                  style={{
                    gridTemplateColumns: `repeat(${availableTracks.length}, minmax(0, 1fr))`,
                  }}
                >
                  {availableTracks.map((trackName) => {
                    const isTrackActive = userCurrentTrack === trackName;
                    const trackTiers = trackColumns[trackName] || [];

                    return (
                      <div
                        key={trackName}
                        className="flex flex-col items-center space-y-0 w-full"
                      >
                        {/* Track Header */}
                        <div className="flex items-center justify-center gap-1.5 pb-3">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isTrackActive ? "bg-blue-500" : "bg-slate-400"
                            }`}
                          />
                          <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                            {trackName}
                          </h4>
                          {isTrackActive && (
                            <span className="text-[9px] font-bold text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/60 px-1.5 py-0.2 rounded-full">
                              Your Track
                            </span>
                          )}
                        </div>

                        {/* Track Nodes */}
                        <div className="flex flex-col items-center space-y-0 w-full">
                          {trackTiers.map((tier, idx) => (
                            <Fragment key={tier.name}>
                              {idx > 0 && (
                                <div className="w-0.5 h-4 bg-slate-300 dark:bg-slate-700" />
                              )}
                              {renderAllTracksNode(tier)}
                            </Fragment>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-width Lifetime Milestones Ribbon below (if present) */}
      {milestones && milestones.length > 0 && (
        <div className="w-full pt-4 border-t border-slate-200/60 dark:border-slate-800">
          <MilestoneRibbon
            milestones={milestones}
            currentStats={currentStats}
            targets={targets}
            onSetTarget={(name) => onSetTarget?.(name)}
            onRemoveTarget={(id) => onRemoveTarget?.(id)}
            definitionName={definitionName}
          />
        </div>
      )}

    </div>
  );
}
