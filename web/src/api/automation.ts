import apiClient, { isAxiosError } from "./client"
import { automationsChanged } from "./invalidation"
import type {
    Automation,
    CreateAutomationInput,
    UpdateAutomationInput,
} from "../types/automation"

const api = apiClient

export async function getAutomations(): Promise<Automation[]> {
    try {
        const { data } = await api.get<Automation[]>("/automations")
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error("Failed to fetch automations", error)
        throw error
    }
}

export async function getAutomation(id: number): Promise<Automation> {
    try {
        const { data } = await api.get<Automation>(`/automations/${id}`)
        return data
    } catch (error) {
        console.error("Failed to fetch automation %s", id, error)
        throw error
    }
}

export async function createAutomation(input: CreateAutomationInput): Promise<Automation> {
    try {
        const { data } = await api.post<Automation>("/automations", input)
        automationsChanged();
        return data
    } catch (error) {
        console.error("Failed to create automation", error)
        throw error
    }
}

export async function updateAutomation(id: number, input: UpdateAutomationInput): Promise<void> {
    try {
        await api.patch(`/automations/${id}`, input)
        automationsChanged();
    } catch (error) {
        console.error("Failed to update automation %s", id, error)
        throw error
    }
}

export async function deleteAutomation(id: number): Promise<void> {
    try {
        await api.delete(`/automations/${id}`)
        automationsChanged();
    } catch (error) {
        console.error("Failed to delete automation %s", id, error)
        throw error
    }
}

export async function testAutomation(id: number, trackerSlug?: string): Promise<void> {
    try {
        const url = trackerSlug != null
            ? `/automations/${id}/test?tracker_slug=${trackerSlug}`
            : `/automations/${id}/test`
        await api.post(url)
    } catch (error) {
        console.error("Failed to test automation %s", id, error)
        throw error
    }
}

export async function getTrackerAutomations(trackerSlug: string): Promise<Automation[]> {
    try {
        const { data } = await api.get<Automation[]>(`/trackers/${trackerSlug}/automations`)
        return Array.isArray(data) ? data : [];
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) {
            return []
        }
        console.error("Failed to fetch automations for tracker %s", trackerSlug, error)
        throw error
    }
}

export async function linkTrackersToAutomation(automationId: number, trackerSlugs: string[]): Promise<void> {
    try {
        await api.post(`/automations/${automationId}/trackers`, { tracker_slugs: trackerSlugs })
        automationsChanged();
    } catch (error) {
        console.error("Failed to link trackers to automation %s", automationId, error)
        throw error
    }
}

export async function replaceAutomationTrackers(automationId: number, trackerSlugs: string[]): Promise<void> {
    try {
        await api.put(`/automations/${automationId}/trackers`, { tracker_slugs: trackerSlugs })
        automationsChanged();
    } catch (error) {
        console.error("Failed to replace trackers for automation %s", automationId, error)
        throw error
    }
}

export async function unlinkTrackerFromAutomation(automationId: number, trackerSlug: string): Promise<void> {
    try {
        await api.delete(`/automations/${automationId}/trackers/${trackerSlug}`)
        automationsChanged();
    } catch (error) {
        console.error("Failed to unlink tracker %s from automation %s", trackerSlug, automationId, error)
        throw error
    }
}
