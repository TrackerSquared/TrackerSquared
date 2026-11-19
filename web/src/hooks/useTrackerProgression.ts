import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Target, TargetType } from "../types/tracker";
import { queries } from "../api/queries";
import { createTrackerTarget, deleteTarget } from "../api/progression";

export function useTrackerProgression(trackerSlug: string | null | undefined) {
  const isValid = !!trackerSlug;
  // Disabled without a tracker, so the empty slug in the key is never fetched.
  const slug = trackerSlug ?? "";
  const queryClient = useQueryClient();
  const progressionQuery = useQuery({ ...queries.tracker.progression(slug), enabled: isValid });
  const eventsQuery = useQuery({ ...queries.tracker.groupEvents(slug), enabled: isValid });
  const targetsQuery = useQuery({ ...queries.tracker.targets(slug), enabled: isValid });

  const progression = useMemo(() => progressionQuery.data ?? [], [progressionQuery.data]);
  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);
  const targets = useMemo(() => targetsQuery.data ?? [], [targetsQuery.data]);
  const setTargets = useCallback(
    (update: (prev: Target[] | undefined) => Target[]) =>
      queryClient.setQueryData(queries.tracker.targets(slug).queryKey, update),
    [queryClient, slug]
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
      if (!trackerSlug) return null;
      try {
        const newTarget = await createTrackerTarget(trackerSlug, {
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
    [trackerSlug, setTargets]
  );

  const handleRemoveTarget = useCallback(
    async (targetId: number): Promise<void> => {
      if (!trackerSlug) return;
      try {
        await deleteTarget(trackerSlug, targetId);
        setTargets((prev = []) => prev.filter((t) => t.id !== targetId));
      } catch (err) {
        console.error("Failed to remove target:", err);
        throw err;
      }
    },
    [trackerSlug, setTargets]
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
