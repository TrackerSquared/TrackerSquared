export type JobCategory = "tracker_sync" | "automation_job" | "target_job" | "version" | "tracker_event_check" | (string & {});

export interface Job {
    id: number;
    category: JobCategory;
    payload: Record<string, string>;
    last_run: string;
    next_run: string;
    cooldown_seconds: number;
}
