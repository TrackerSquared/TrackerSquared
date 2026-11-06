import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Target, TargetType } from "../types/tracker";
import { queries } from "../api/queries";
import { createTrackerTarget, deleteTarget } from "../api/progression";

export function useTrackerProgression(trackerId: number | null | undefined) {
  const isValid = trackerId != null && Number.isFinite(trackerId);
  // Disabled without a tracker, so the id in the key is never fetched.
  const id = trackerId ?? NaN;
  const queryClient = useQueryClient();
  const progressionQuery = useQuery({ ...queries.tracker.progression(id), enabled: isValid });
  const eventsQuery = useQuery({ ...queries.tracker.groupEvents(id), enabled: isValid });
  const targetsQuery = useQuery({ ...queries.tracker.targets(id), enabled: isValid });

  const progression = useMemo(() => progressionQuery.data ?? [], [progressionQuery.data]);
  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);
  const targets = useMemo(() => targetsQuery.data ?? [], [targetsQuery.data]);
  const setTargets = useCallback(
    (update: (prev: Target[] | undefined) => Target[]) =>
      queryClient.setQueryData(queries.tracker.targets(id).queryKey, update),
    [queryClient, id]
  );
  const all = [progressionQuery, eventsQuery, targetsQuery];
  const isLoading = all.some((q) => q.isLoading);
  const isRefreshing = all.some((q) => q.isRefetching);
  const error = progressionQuery.error ?? eventsQuery.error ?? targetsQuery.error;

  const refetchProgression = progressionQuery.refetch;
  const refetchEvents = eventsQuery.refetch;
  const refetchTargets = targetsQuery.refetch;
  const refetch = useCallback(async () => {
    await Promise.all([refetchProgression(), refetchEvents(), refetchTargets()]);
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
