import apiClient, { isAxiosError } from "./client"
import queryCache from "../utils/cache"
import type {
    Automation,
    CreateAutomationInput,
    UpdateAutomationInput,
} from "../types/automation"

const api = apiClient

export async function getAutomations(forceRefresh = false): Promise<Automation[]> {
    const cacheKey = "automations:all";
    if (!forceRefresh) {
        const cached = queryCache.get<Automation[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<Automation[]>("/automations")
        const list = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, list, 180_000);
        return list;
    } catch (error) {
        console.error("Failed to fetch automations", error)
        throw error
    }
}

export async function getAutomation(id: number, forceRefresh = false): Promise<Automation> {
    const cacheKey = `automation:${id}`;
    if (!forceRefresh) {
        const cached = queryCache.get<Automation>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<Automation>(`/automations/${id}`)
        queryCache.set(cacheKey, data, 180_000);
        return data
    } catch (error) {
        console.error(`Failed to fetch automation ${id}`, error)
        throw error
    }
}

export async function createAutomation(input: CreateAutomationInput): Promise<Automation> {
    try {
        const { data } = await api.post<Automation>("/automations", input)
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        return data
    } catch (error) {
        console.error("Failed to create automation", error)
        throw error
    }
}

export async function updateAutomation(id: number, input: UpdateAutomationInput): Promise<void> {
    try {
        await api.patch(`/automations/${id}`, input)
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        queryCache.invalidate(`automation:${id}`);
    } catch (error) {
        console.error(`Failed to update automation ${id}`, error)
        throw error
    }
}

export async function deleteAutomation(id: number): Promise<void> {
    try {
        await api.delete(`/automations/${id}`)
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        queryCache.invalidate(`automation:${id}`);
    } catch (error) {
        console.error(`Failed to delete automation ${id}`, error)
        throw error
    }
}

export async function testAutomation(id: number, trackerId?: number): Promise<void> {
    try {
        const url = trackerId != null
            ? `/automations/${id}/test?tracker_id=${trackerId}`
            : `/automations/${id}/test`
        await api.post(url)
    } catch (error) {
        console.error(`Failed to test automation ${id}`, error)
        throw error
    }
}

export async function getTrackerAutomations(trackerId: number, forceRefresh = false): Promise<Automation[]> {
    const cacheKey = `tracker_automations:${trackerId}`;
    if (!forceRefresh) {
        const cached = queryCache.get<Automation[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<Automation[]>(`/trackers/${trackerId}/automations`)
        const list = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, list, 180_000);
        return list;
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) {
            queryCache.set(cacheKey, [], 180_000);
            return []
        }
        console.error(`Failed to fetch automations for tracker ${trackerId}`, error)
        throw error
    }
}

export async function linkTrackersToAutomation(automationId: number, trackerIds: number[]): Promise<void> {
    try {
        await api.post(`/automations/${automationId}/trackers`, { tracker_ids: trackerIds })
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        queryCache.invalidate(`automation:${automationId}`);
    } catch (error) {
        console.error(`Failed to link trackers to automation ${automationId}`, error)
        throw error
    }
}

export async function replaceAutomationTrackers(automationId: number, trackerIds: number[]): Promise<void> {
    try {
        await api.put(`/automations/${automationId}/trackers`, { tracker_ids: trackerIds })
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        queryCache.invalidate(`automation:${automationId}`);
    } catch (error) {
        console.error(`Failed to replace trackers for automation ${automationId}`, error)
        throw error
    }
}

export async function unlinkTrackerFromAutomation(automationId: number, trackerId: number): Promise<void> {
    try {
        await api.delete(`/automations/${automationId}/trackers/${trackerId}`)
        queryCache.invalidate("automations");
        queryCache.invalidate("tracker_automations");
        queryCache.invalidate(`automation:${automationId}`);
    } catch (error) {
        console.error(`Failed to unlink tracker ${trackerId} from automation ${automationId}`, error)
        throw error
    }
}
