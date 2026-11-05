import type { GroupEvent, GroupEventType, GroupProgression, Target, TargetProgression, CreateTargetInput, ToDTO } from "../types/tracker";
import apiClient from "./client";
import queryCache from "../utils/cache";

const api = apiClient;

export type GroupEventDTO = ToDTO<GroupEvent>;
export type TargetDTO = ToDTO<Target>;
export type TargetProgressionDTO = ToDTO<TargetProgression>;

function parseGroupEvent(dto: GroupEventDTO): GroupEvent {
  return {
    ...dto,
    timestamp: new Date(dto.timestamp),
  };
}

function parseTarget(dto: TargetDTO): Target {
  return {
    ...dto,
    achieved_at: dto.achieved_at ? new Date(dto.achieved_at) : null,
    created_at: new Date(dto.created_at),
  };
}

function parseTargetProgression(dto: TargetProgressionDTO): TargetProgression {
  return {
    ...dto,
    achieved_at: dto.achieved_at ? new Date(dto.achieved_at) : null,
    created_at: new Date(dto.created_at),
  };
}

export async function getTrackerProgression(
  trackerId: number
): Promise<GroupProgression[]> {
  try {
    const { data } = await api.get<GroupProgression[]>(`/trackers/${trackerId}/progression`);
    if (!data || !Array.isArray(data)) return [];
    return data;
  } catch (error) {
    console.error(`Failed to fetch progression for tracker ${trackerId}`, error);
    throw error;
  }
}

export async function getTrackerGroupEvents(
  trackerId: number
): Promise<GroupEvent[]> {
  try {
    const { data } = await api.get<GroupEventDTO[]>(`/trackers/${trackerId}/group-events`);
    if (!data || !Array.isArray(data)) return [];
    return data.map(parseGroupEvent);
  } catch (error) {
    console.error(`Failed to fetch group events for tracker ${trackerId}`, error);
    throw error;
  }
}

export async function getTrackerTargets(
  trackerId: number
): Promise<Target[]> {
  try {
    const { data } = await api.get<TargetDTO[]>(`/trackers/${trackerId}/targets`);
    if (!data || !Array.isArray(data)) return [];
    return data.map(parseTarget);
  } catch (error) {
    console.error(`Failed to fetch targets for tracker ${trackerId}`, error);
    throw error;
  }
}

export async function getAllTargets(
): Promise<TargetProgression[]> {
  try {
    const { data } = await api.get<TargetProgressionDTO[]>("/targets");
    if (!data || !Array.isArray(data)) return [];
    return data.map(parseTargetProgression);
  } catch (error) {
    console.error("Failed to fetch all targets", error);
    throw error;
  }
}

export async function createTrackerTarget(
  trackerId: number,
  target: CreateTargetInput
): Promise<Target> {
  const { data } = await api.post<TargetDTO>(`/trackers/${trackerId}/targets`, target);
  queryCache.invalidate(`tracker_targets:${trackerId}`);
  queryCache.invalidate("all_targets");
  return parseTarget(data);
}

export async function deleteTarget(trackerId: number, targetId: number): Promise<void> {
  await api.delete(`/targets/${targetId}`);
  queryCache.invalidate(`tracker_targets:${trackerId}`);
  queryCache.invalidate("all_targets");
}

export async function deleteTargetById(targetId: number, trackerId?: number): Promise<void> {
  await api.delete(`/targets/${targetId}`);
  queryCache.invalidate("all_targets");
  if (trackerId != null) {
    queryCache.invalidate(`tracker_targets:${trackerId}`);
  }
}

// Deletes run independently, so some can succeed while others fail. The cache
// is cleared either way, and any failure is reported with how many were lost.
export async function clearCompletedTargets(targetIds: number[]): Promise<void> {
  const results = await Promise.allSettled(targetIds.map((id) => api.delete(`/targets/${id}`)));
  queryCache.invalidate("all_targets");
  queryCache.invalidate(/^tracker_targets:/);

  const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failures.length > 0) {
    const reason = failures[0].reason instanceof Error ? failures[0].reason.message : String(failures[0].reason);
    throw new Error(`${failures.length} of ${targetIds.length} could not be deleted: ${reason}`);
  }
}

export async function getAllGroupEvents(
  from?: Date,
  to?: Date
): Promise<GroupEvent[]> {
  const params = new URLSearchParams();
  if (from) params.set("from", from.toISOString());
  if (to) params.set("to", to.toISOString());
  const queryString = params.toString() ? `?${params.toString()}` : "";

  try {
    const { data } = await api.get<GroupEventDTO[]>(`/group-events${queryString}`);
    if (!data || !Array.isArray(data)) return [];
    return data.map(parseGroupEvent);
  } catch (error) {
    console.error("Failed to fetch fleet group events", error);
    throw error;
  }
}

export interface UpdateGroupEventInput {
  tracker_id?: number;
  from_group?: string | null;
  to_group: string;
  event_type: GroupEventType;
  timestamp: Date | string;
}

export async function updateGroupEvent(
  id: number,
  event: UpdateGroupEventInput
): Promise<void> {
  const payload = {
    id,
    tracker_id: event.tracker_id || 0,
    from_group: event.from_group !== undefined ? event.from_group : null,
    to_group: event.to_group,
    event_type: event.event_type,
    timestamp:
      event.timestamp instanceof Date
        ? event.timestamp.toISOString()
        : new Date(event.timestamp).toISOString(),
  };
  await api.put(`/group-events/${id}`, payload);
  queryCache.invalidate(/^all_group_events/);
  queryCache.invalidate(/^tracker_group_events/);
}

export async function deleteGroupEvent(id: number): Promise<void> {
  await api.delete(`/group-events/${id}`);
  queryCache.invalidate(/^all_group_events/);
  queryCache.invalidate(/^tracker_group_events/);
}
