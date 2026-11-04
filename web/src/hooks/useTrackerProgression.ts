import { useState, useEffect, useCallback } from "react";
import type { GroupEvent, GroupProgression, Target, TargetType } from "../types/tracker";
import {
  getTrackerProgression,
  getTrackerGroupEvents,
  getTrackerTargets,
  createTrackerTarget,
  deleteTarget,
} from "../api/progression";

import queryCache from "../utils/cache";

export function useTrackerProgression(trackerId: number | null | undefined) {
  const isValid = trackerId != null && Number.isFinite(trackerId);
  const progKey = isValid ? `tracker_progression:${trackerId}` : "";
  const eventsKey = isValid ? `tracker_group_events:${trackerId}` : "";
  const targetsKey = isValid ? `tracker_targets:${trackerId}` : "";

  const [progression, setProgression] = useState<GroupProgression[]>(() => {
    return isValid ? (queryCache.get<GroupProgression[]>(progKey) || []) : [];
  });
  const [events, setEvents] = useState<GroupEvent[]>(() => {
    return isValid ? (queryCache.get<GroupEvent[]>(eventsKey) || []) : [];
  });
  const [targets, setTargets] = useState<Target[]>(() => {
    return isValid ? (queryCache.get<Target[]>(targetsKey) || []) : [];
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (!isValid) return false;
    return !queryCache.has(progKey) || !queryCache.has(eventsKey) || !queryCache.has(targetsKey);
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const refetch = useCallback(async (forceRefresh = false) => {
    if (!isValid) return;
    if (forceRefresh) {
      setIsRefreshing(true);
      queryCache.invalidate(progKey);
      queryCache.invalidate(eventsKey);
      queryCache.invalidate(targetsKey);
    } else if (!queryCache.has(progKey) || !queryCache.has(eventsKey) || !queryCache.has(targetsKey)) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [progData, eventsData, targetsData] = await Promise.all([
        getTrackerProgression(trackerId!, forceRefresh).catch((err) => {
          console.warn("Could not load progression:", err);
          return [] as GroupProgression[];
        }),
        getTrackerGroupEvents(trackerId!, forceRefresh).catch((err) => {
          console.warn("Could not load group events:", err);
          return [] as GroupEvent[];
        }),
        getTrackerTargets(trackerId!, forceRefresh).catch((err) => {
          console.warn("Could not load tracker targets:", err);
          return [] as Target[];
        }),
      ]);
      setProgression(progData);
      setEvents(eventsData);
      setTargets(targetsData);
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Failed to load progression data"));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isValid, trackerId, progKey, eventsKey, targetsKey]);

  useEffect(() => {
    if (!isValid) return;

    let ignore = false;

    Promise.all([
      getTrackerProgression(trackerId!),
      getTrackerGroupEvents(trackerId!),
      getTrackerTargets(trackerId!),
    ])
      .then(([progData, eventsData, targetsData]) => {
        if (!ignore) {
          setProgression(progData);
          setEvents(eventsData);
          setTargets(targetsData);
          setError(null);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err instanceof Error ? err : new Error("Failed to load progression data"));
          setIsLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [isValid, trackerId, progKey, eventsKey, targetsKey]);

  const handleSetTarget = useCallback(
    async (targetRef: string, targetType: TargetType = "user_group"): Promise<Target | null> => {
      if (!trackerId) return null;
      try {
        const newTarget = await createTrackerTarget(trackerId, {
          target_type: targetType,
          target_ref: targetRef,
        });
        setTargets((prev) => [...prev.filter((t) => t.id !== newTarget.id), newTarget]);
        return newTarget;
      } catch (err) {
        console.error("Failed to create target:", err);
        throw err;
      }
    },
    [trackerId]
  );

  const handleRemoveTarget = useCallback(
    async (targetId: number): Promise<void> => {
      if (!trackerId) return;
      try {
        await deleteTarget(trackerId, targetId);
        setTargets((prev) => prev.filter((t) => t.id !== targetId));
      } catch (err) {
        console.error("Failed to remove target:", err);
        throw err;
      }
    },
    [trackerId]
  );

  return {
    progression,
    events,
    targets,
    isLoading,
    isRefreshing,
    error,
    refetch,
    setTarget: handleSetTarget,
    removeTarget: handleRemoveTarget,
  };
}
