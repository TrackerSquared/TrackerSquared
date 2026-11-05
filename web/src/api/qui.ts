import apiClient, { isAxiosError } from "./client"
import queryCache from "../utils/cache"
import type { QuiCredentials, QuiConfigurations, QuiTracker } from "../types/qui"

const api = apiClient

let quiConfigurationsCache: QuiConfigurations | null = null
let quiConfigurationsPromise: Promise<QuiConfigurations> | null = null

export async function getQuiConfigurations(forceRefresh = false): Promise<QuiConfigurations> {
    if (quiConfigurationsCache && !forceRefresh) {
        return quiConfigurationsCache
    }
    if (quiConfigurationsPromise && !forceRefresh) {
        return quiConfigurationsPromise
    }

    quiConfigurationsPromise = api.get<QuiConfigurations>("/qui/trackers-configuration")
        .then((res) => {
            quiConfigurationsCache = res.data && typeof res.data === "object" ? res.data : {}
            quiConfigurationsPromise = null
            return quiConfigurationsCache
        })
        .catch((err) => {
            quiConfigurationsPromise = null
            console.error("Failed to fetch qui tracker configurations", err)
            throw err
        })

    return quiConfigurationsPromise
}

export function clearQuiConfigurationsCache(): void {
    quiConfigurationsCache = null
    quiConfigurationsPromise = null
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
        clearQuiConfigurationsCache()
        queryCache.invalidate("qui_credentials")
    } catch (err) {
        console.error("Failed to update qui credentials", err)
        throw err
    }
}

export async function deleteQuiCredentials(): Promise<void> {
    try {
        await api.delete("/qui/credentials")
        clearQuiConfigurationsCache()
        queryCache.invalidate("qui_credentials")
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

export async function getTrackerQui(trackerId: number): Promise<QuiTracker | null> {
    try {
        const { data } = await api.get<QuiTracker>(`/trackers/${trackerId}/qui`)
        return data
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return null
        }
        console.error(`Failed to fetch qui settings for tracker ${trackerId}`, err)
        throw err
    }
}

export async function saveTrackerQui(trackerId: number, quiTracker: QuiTracker): Promise<void> {
    try {
        await api.put(`/trackers/${trackerId}/qui`, quiTracker)
        queryCache.invalidate(`tracker_qui:${trackerId}`);
    } catch (err) {
        console.error(`Failed to save qui settings for tracker ${trackerId}`, err)
        throw err
    }
}

export async function deleteTrackerQui(trackerId: number): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerId}/qui`)
        queryCache.invalidate(`tracker_qui:${trackerId}`);
    } catch (err) {
        console.error(`Failed to delete qui settings for tracker ${trackerId}`, err)
        throw err
    }
}
