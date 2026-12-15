import apiClient from "./client";
import type { Job } from "../types/job";

const api = apiClient;

export async function getJobs(): Promise<Job[]> {
    try {
        const { data } = await api.get<Job[]>("/jobs");
        return Array.isArray(data) ? data : [];
    } catch (err) {
        console.error("Failed to fetch jobs", err);
        throw err;
    }
}

// Makes the job due now, so the scheduler runs it on its next tick.
export async function queueJob(id: number): Promise<void> {
    try {
        await api.post(`/jobs/${id}/run`);
    } catch (err) {
        console.error("Failed to queue job", err);
        throw err;
    }
}
