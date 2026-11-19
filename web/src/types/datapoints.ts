import type { DataSource, StandardMetricKey, Tracker, TrackerDataPoint } from "./tracker";

export interface DataPointFilterParams {
  limit?: number;
  offset?: number;
  tracker_slug?: string;
  from?: Date | string;
  to?: Date | string;
  resolution?: string;
  order?: "ASC" | "DESC";
  source?: DataSource;
  // Only points where every one of these fields has a value.
  contains?: StandardMetricKey[];
  // Only points where every one of these fields is empty.
  missing?: StandardMetricKey[];
}

// What the server needs to find one datapoint.
export interface DataPointKey {
  tracker_slug: string;
  timestamp: Date;
  source: DataSource;
}

export type BulkDataAction =
  | { action: "delete" }
  | { action: "clear_fields"; fields: StandardMetricKey[] }
  | { action: "change_source"; source: DataSource };

export type BulkDataRequest = BulkDataAction & { points: DataPointKey[] };

export interface BulkDataResponse {
  count: number;
}

export interface DataPointCountResponse {
  count: number;
}

export interface UpdateDataPointInput {
  upload: number | null;
  download: number | null;
  bonus_points: number | null;
  seeding: number | null;
  seedsize: number | null;
  uploads: number | null;
  snatched: number | null;
  tokens: number | null;
  required_ratio: number | null;
  average_seedtime?: number | null;
}

export interface DatapointWithTracker {
  datapoint: TrackerDataPoint;
  tracker?: Tracker;
}

export interface ToastNotification {
  id: string;
  type: "success" | "error";
  title: string;
  message: string;
}
