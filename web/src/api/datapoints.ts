import apiClient, { isAxiosError } from "./client";
import type { DataSource, TrackerDataPoint, TrackerDataPointDTO } from "../types/tracker";
import type {
  BulkDataRequest,
  BulkDataResponse,
  DataPointCountResponse,
  DataPointFilterParams,
  DataPointKey,
  UpdateDataPointInput,
} from "../types/datapoints";

const api = apiClient;

function parseTrackerData(dto: TrackerDataPointDTO): TrackerDataPoint {
  return {
    ...dto,
    timestamp: new Date(dto.timestamp),
  };
}

function toIsoString(timestamp: Date | string): string {
  if (timestamp instanceof Date) {
    return timestamp.toISOString();
  }
  return new Date(timestamp).toISOString();
}

import queryCache from "../utils/cache";
import { datapointKey } from "../utils/sources";

// Everything that shows datapoints, or figures derived from them.
export function invalidateDataPointQueries(trackerIds: Iterable<number>) {
  queryCache.invalidate("datapoints");
  queryCache.invalidate("datapoints_count");
  queryCache.invalidate("analytics");
  queryCache.invalidate("trackers_with_stats");
  for (const trackerId of new Set(trackerIds)) {
    queryCache.invalidate(`tracker_data:${trackerId}`);
    queryCache.invalidate(`tracker_stats:${trackerId}`);
  }
}

// The server takes each list as one comma-separated parameter.
function addFieldParams(queryParams: Record<string, string | number>, params: DataPointFilterParams) {
  if (params.contains?.length) queryParams.contains = params.contains.join(",");
  if (params.missing?.length) queryParams.missing = params.missing.join(",");
}

export async function listDataPoints(
  params: DataPointFilterParams = {},
  forceRefresh = false
): Promise<TrackerDataPoint[]> {
  const cacheKey = `datapoints:${JSON.stringify(params)}`;
  if (!forceRefresh) {
    const cached = queryCache.get<TrackerDataPoint[]>(cacheKey);
    if (cached) return cached;
  }
  try {
    const queryParams: Record<string, string | number> = {};
    if (params.limit !== undefined) queryParams.limit = params.limit;
    if (params.offset !== undefined) queryParams.offset = params.offset;
    if (params.from !== undefined) {
      queryParams.from =
        params.from instanceof Date ? params.from.toISOString() : params.from;
    }
    if (params.to !== undefined) {
      queryParams.to =
        params.to instanceof Date ? params.to.toISOString() : params.to;
    }
    if (params.resolution !== undefined) queryParams.resolution = params.resolution;
    if (params.order !== undefined) queryParams.order = params.order;
    if (params.source !== undefined) queryParams.source = params.source;
    addFieldParams(queryParams, params);

    const endpoint =
      params.tracker_id !== undefined && params.tracker_id !== 0
        ? `/trackers/${params.tracker_id}/data`
        : `/data`;

    const { data } = await api.get<TrackerDataPointDTO[]>(endpoint, {
      params: queryParams,
    });
    if (!data || !Array.isArray(data)) {
      return [];
    }
    const parsed = data.map(parseTrackerData);
    queryCache.set(cacheKey, parsed, 120_000);
    return parsed;
  } catch (error) {
    console.error("Failed to list datapoints", error);
    throw error;
  }
}

export async function getDataPointsCount(
  params: DataPointFilterParams = {},
  forceRefresh = false
): Promise<number> {
  const cacheKey = `datapoints_count:${JSON.stringify(params)}`;
  if (!forceRefresh) {
    const cached = queryCache.get<number>(cacheKey);
    if (cached !== null) return cached;
  }
  try {
    const queryParams: Record<string, string | number> = {};
    if (params.tracker_id !== undefined && params.tracker_id !== 0) {
      queryParams.tracker_id = params.tracker_id;
    }
    if (params.from !== undefined) {
      queryParams.from =
        params.from instanceof Date ? params.from.toISOString() : params.from;
    }
    if (params.to !== undefined) {
      queryParams.to =
        params.to instanceof Date ? params.to.toISOString() : params.to;
    }
    if (params.source !== undefined) {
      queryParams.source = params.source;
    }
    addFieldParams(queryParams, params);
    const { data } = await api.get<DataPointCountResponse>("/data/count", {
      params: queryParams,
    });
    const count = data.count;
    queryCache.set(cacheKey, count, 120_000);
    return count;
  } catch (error) {
    console.error("Failed to fetch datapoints count", error);
    throw error;
  }
}

export async function getSingleDataPoint(
  trackerId: number,
  timestamp: Date | string,
  source: DataSource
): Promise<TrackerDataPoint> {
  try {
    const iso = toIsoString(timestamp);
    const { data } = await api.get<TrackerDataPointDTO>(
      `/trackers/${trackerId}/data`,
      {
        params: { timestamp: iso, source },
      }
    );
    return parseTrackerData(data);
  } catch (error) {
    console.error(`Failed to get datapoint for tracker ${trackerId}`, error);
    throw error;
  }
}

export async function updateDataPoint(
  trackerId: number,
  timestamp: Date | string,
  source: DataSource,
  data: UpdateDataPointInput
): Promise<void> {
  try {
    const iso = toIsoString(timestamp);
    await api.put(`/trackers/${trackerId}/data`, data, {
      params: { timestamp: iso, source },
    });
    invalidateDataPointQueries([trackerId]);
  } catch (error) {
    console.error(`Failed to update datapoint for tracker ${trackerId}`, error);
    throw error;
  }
}

export async function deleteDataPoint(
  trackerId: number,
  timestamp: Date | string,
  source: DataSource
): Promise<void> {
  try {
    const iso = toIsoString(timestamp);
    await api.delete(`/trackers/${trackerId}/data`, {
      params: { timestamp: iso, source },
    });
    invalidateDataPointQueries([trackerId]);
  } catch (error) {
    console.error(`Failed to delete datapoint for tracker ${trackerId}`, error);
    throw error;
  }
}

// Every datapoint matching the filters, unpaged and uncached. Used to select
// all matches for a bulk action.
export async function listAllDataPoints(
  params: Omit<DataPointFilterParams, "limit" | "offset"> = {}
): Promise<TrackerDataPoint[]> {
  return listDataPoints(params, true);
}

// A failed bulk request. Nothing was changed, since the server runs each
// request in one transaction. `failedPoint` is the point it stopped at, when
// the failure was about a particular point.
export class BulkDataError extends Error {
  status: number | undefined;
  failedPoint: DataPointKey | undefined;

  constructor(message: string, status?: number, failedPoint?: DataPointKey) {
    super(message);
    this.name = "BulkDataError";
    this.status = status;
    this.failedPoint = failedPoint;
  }
}

interface FailedPointDTO {
  tracker_id: number;
  timestamp: string;
  source: DataSource;
}

// Returns how many points the server changed. With `invalidate: false` the
// caller must call invalidateDataPointQueries itself, e.g. once its own
// animation has finished, so a refetch doesn't replace rows mid-animation.
export async function bulkUpdateDataPoints(
  request: BulkDataRequest,
  { invalidate = true }: { invalidate?: boolean } = {}
): Promise<number> {
  // A repeated point would make the server's second match fail with a 404.
  const seen = new Set<string>();
  const points = request.points.filter((p) => {
    const key = datapointKey(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  try {
    const { data } = await api.post<BulkDataResponse>("/data/bulk", {
      ...request,
      points: points.map((p) => ({
        tracker_id: p.tracker_id,
        timestamp: p.timestamp.toISOString(),
        source: p.source,
      })),
    });
    if (invalidate) invalidateDataPointQueries(points.map((p) => p.tracker_id));
    return data.count;
  } catch (error) {
    if (!isAxiosError(error)) throw error;
    const body = error.response?.data as { failed_point?: FailedPointDTO } | undefined;
    const failed = body?.failed_point;
    // A 404 means the list on screen is out of date, so reload it.
    if (error.response?.status === 404) invalidateDataPointQueries(points.map((p) => p.tracker_id));
    throw new BulkDataError(
      error.message,
      error.response?.status,
      failed ? { ...failed, timestamp: new Date(failed.timestamp) } : undefined
    );
  }
}
