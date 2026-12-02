import apiClient, { isAxiosError } from "./client"
import { quiSettingsChanged, trackerQuiChanged } from "./invalidation"
import type { QuiCredentials, QuiGroups, QuiTracker } from "../types/qui"
import { quiErrorText } from "../utils/qui"

const api = apiClient

export async function getQuiGroups(): Promise<QuiGroups> {
    try {
        const { data } = await api.get<QuiGroups>("/qui/groups")
        return data && typeof data === "object" ? data : {}
    } catch (err) {
        console.error("Failed to fetch qui tracker groups", err)
        throw err
    }
}

export async function getQuiCredentials(): Promise<QuiCredentials | null> {
    try {
        const { data } = await api.get<QuiCredentials>("/qui/credentials")
        return data
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return null
        }
        console.error("Failed to fetch qui credentials", err)
        throw err
    }
}

export async function updateQuiCredentials(creds: QuiCredentials): Promise<void> {
    try {
        await api.put("/qui/credentials", creds)
        quiSettingsChanged()
    } catch (err) {
        console.error("Failed to update qui credentials", err)
        throw err
    }
}

export async function deleteQuiCredentials(): Promise<void> {
    try {
        await api.delete("/qui/credentials")
        quiSettingsChanged()
    } catch (err) {
        console.error("Failed to delete qui credentials", err)
        throw err
    }
}

export async function testQuiCredentials(creds?: QuiCredentials): Promise<void> {
    try {
        await api.post("/qui/credentials/test", creds || {})
    } catch (err) {
        console.error("Failed to test qui credentials", err)
        throw err
    }
}

export async function getTrackerQui(trackerSlug: string): Promise<QuiTracker | null> {
    try {
        const { data } = await api.get<QuiTracker>(`/trackers/${trackerSlug}/qui`)
        return data
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return null
        }
        console.error("Failed to fetch qui settings for tracker %s", trackerSlug, err)
        throw err
    }
}

export async function saveTrackerQui(trackerSlug: string, quiTracker: QuiTracker): Promise<void> {
    try {
        await api.put(`/trackers/${trackerSlug}/qui`, quiTracker)
        trackerQuiChanged(trackerSlug);
    } catch (err) {
        console.error("Failed to save qui settings for tracker %s", trackerSlug, err)
        throw err
    }
}

export async function deleteTrackerQui(trackerSlug: string): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerSlug}/qui`)
        trackerQuiChanged(trackerSlug);
    } catch (err) {
        console.error("Failed to delete qui settings for tracker %s", trackerSlug, err)
        throw err
    }
}

// A failed qui request as a sentence for the user. See quiErrorText.
export function quiErrorMessage(err: unknown): string {
    const status = isAxiosError(err) ? err.response?.status : undefined
    return quiErrorText(status, err instanceof Error ? err.message : undefined)
}
