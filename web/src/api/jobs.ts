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
