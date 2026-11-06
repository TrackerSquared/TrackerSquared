import { queryKeys } from "../api/queryKeys";
import { useCallback, useMemo } from "react";
import { useQuery } from "./useQuery";
import type { GroupEvent, GroupProgression, Target, TargetType } from "../types/tracker";
import {
  getTrackerProgression,
  getTrackerGroupEvents,
  getTrackerTargets,
  createTrackerTarget,
  deleteTarget,
} from "../api/progression";

export function useTrackerProgression(trackerId: number | null | undefined) {
  const isValid = trackerId != null && Number.isFinite(trackerId);
  const progressionQuery = useQuery<GroupProgression[]>(
    queryKeys.tracker.progression(trackerId!),
    () => getTrackerProgression(trackerId!),
    { enabled: isValid }
  );
  const eventsQuery = useQuery<GroupEvent[]>(
    queryKeys.tracker.groupEvents(trackerId!),
    () => getTrackerGroupEvents(trackerId!),
    { enabled: isValid }
  );
  const targetsQuery = useQuery<Target[]>(
    queryKeys.tracker.targets(trackerId!),
    () => getTrackerTargets(trackerId!),
    { enabled: isValid }
  );

  const progression = useMemo(() => progressionQuery.data ?? [], [progressionQuery.data]);
  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);
  const targets = useMemo(() => targetsQuery.data ?? [], [targetsQuery.data]);
  const setTargets = targetsQuery.setData;
  const queries = [progressionQuery, eventsQuery, targetsQuery];
  const isLoading = queries.some((q) => q.isLoading);
  const isRefreshing = queries.some((q) => q.isUpdating);
  const error = progressionQuery.error ?? eventsQuery.error ?? targetsQuery.error;

  const refetchProgression = progressionQuery.refetch;
  const refetchEvents = eventsQuery.refetch;
  const refetchTargets = targetsQuery.refetch;
  const refetch = useCallback(async (forceRefresh = false) => {
    await Promise.all([
      refetchProgression(forceRefresh),
      refetchEvents(forceRefresh),
      refetchTargets(forceRefresh),
    ]);
  }, [refetchProgression, refetchEvents, refetchTargets]);

  const handleSetTarget = useCallback(
    async (targetRef: string, targetType: TargetType = "user_group"): Promise<Target | null> => {
      if (!trackerId) return null;
      try {
        const newTarget = await createTrackerTarget(trackerId, {
          target_type: targetType,
          target_ref: targetRef,
        });
        setTargets((prev = []) => [...prev.filter((t) => t.id !== newTarget.id), newTarget]);
        return newTarget;
      } catch (err) {
        console.error("Failed to create target:", err);
        throw err;
      }
    },
    [trackerId, setTargets]
  );

  const handleRemoveTarget = useCallback(
    async (targetId: number): Promise<void> => {
      if (!trackerId) return;
      try {
        await deleteTarget(trackerId, targetId);
        setTargets((prev = []) => prev.filter((t) => t.id !== targetId));
      } catch (err) {
        console.error("Failed to remove target:", err);
        throw err;
      }
    },
    [trackerId, setTargets]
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
