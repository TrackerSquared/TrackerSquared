import apiClient from "./client";
import queryCache from "../utils/cache";
import type { Job } from "../types/job";

const api = apiClient;

export async function getJobs(forceRefresh = false): Promise<Job[]> {
    const cacheKey = "jobs:all";
    if (!forceRefresh) {
        const cached = queryCache.get<Job[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<Job[]>("/jobs");
        const list = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, list, 180_000);
        return list;
    } catch (err) {
        console.error("Failed to fetch jobs", err);
        throw err;
    }
}
