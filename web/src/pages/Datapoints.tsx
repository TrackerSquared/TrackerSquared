import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { BackLink } from "../components/common/BackLink";
import { useSearchParams } from "react-router-dom";
import { useUpdateSearch, useUrlState } from "../hooks/useUrlState";
import { intParam, rememberParam, storageKey } from "../utils/viewState";
import type { DataSource, StandardMetricKey, Tracker, TrackerDataPoint } from "../types/tracker";
import type {
  DataPointKey,
  UpdateDataPointInput,
} from "../types/datapoints";
import { useToast } from "../context/ToastContext";
import { getTrackers } from "../api/tracker";
import {
  listDataPoints,
  listAllDataPoints,
  getDataPointsCount,
  getSingleDataPoint,
  updateDataPoint,
  deleteDataPoint,
} from "../api/datapoints";
import { DatapointsToolbar } from "../components/datapoints/DatapointsToolbar";
import { DatapointsTable } from "../components/datapoints/DatapointsTable";
import { DatapointsPagination } from "../components/datapoints/DatapointsPagination";
import { DeleteDatapointDialog } from "../components/datapoints/DeleteDatapointDialog";
import { DatapointsBatchBar } from "../components/datapoints/DatapointsBatchBar";
import { BATCH_BAR_SPACE_CLASS } from "../components/common/BatchBar";
import { useQuery } from "../hooks/useQuery";
import { useDelayedFlag } from "../hooks/useDelayedFlag";
import { useSelection } from "../hooks/useSelection";
import { useDatapointBulkActions } from "../hooks/useDatapointBulkActions";
import { isEditable } from "../utils/bulkDatapoints";
import { formatDate } from "../utils/format";
import queryCache from "../utils/cache";
import { datapointKey, isDataSource, isSameDatapoint } from "../utils/sources";
import { isStandardMetricKey } from "../utils/metricKeys";

// Reads a comma-separated field list from the URL, dropping names the server
// would reject.
function parseFieldList(raw: string | null): StandardMetricKey[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").filter(isStandardMetricKey))];
}

interface UrlFilters {
  trackerId: number;
  page: number;
  limit: number;
  source: DataSource | "all";
  contains: StandardMetricKey[];
  missing: StandardMetricKey[];
}

const PAGE_PARAM = intParam({ min: 1 });
const DEFAULT_PAGE_SIZE = 25;
const PAGE_SIZE_KEY = storageKey("datapoints", "page_size");

export function Datapoints() {
  const [searchParams] = useSearchParams();
  const updateSearch = useUpdateSearch();

  // Derived state from URL search params (single source of truth for browser history)
  const selectedTrackerId = searchParams.get("tracker_id")
    ? parseInt(searchParams.get("tracker_id")!, 10)
    : 0;
  const sourceParam = searchParams.get("source");
  const selectedSource: DataSource | "all" = isDataSource(sourceParam) ? sourceParam : "all";
  // A deep link can name the exact point's source. It's separate from the
  // `source` filter so following a link doesn't filter the list.
  const urlTimestamp = searchParams.get("timestamp");
  const pointSourceParam = searchParams.get("point_source");
  const urlPointSource = isDataSource(pointSourceParam) ? pointSourceParam : null;
  const containsParam = searchParams.get("contains");
  const missingParam = searchParams.get("missing");
  const containsFields = useMemo(() => parseFieldList(containsParam), [containsParam]);
  // A field can't be both present and missing; "contains" wins if a URL says so.
  const missingFields = useMemo(
    () => parseFieldList(missingParam).filter((f) => !containsFields.includes(f)),
    [missingParam, containsFields]
  );
  const [page] = useUrlState("page", PAGE_PARAM, 1);
  // Page size is remembered, so it sticks between visits.
  const [pageSize] = useUrlState("limit", PAGE_PARAM, DEFAULT_PAGE_SIZE, { remember: PAGE_SIZE_KEY });

  // Trackers Query
  const {
    data: trackers = [],
    refetch: refetchTrackers,
  } = useQuery<Tracker[]>("trackers:all", () => getTrackers(), {
    staleTimeMs: 300_000,
  });

  const trackerMap = useMemo(() => {
    const map = new Map<number, Tracker>();
    trackers.forEach((t) => map.set(t.id, t));
    return map;
  }, [trackers]);

  const offset = (page - 1) * pageSize;
  const currentParams = useMemo(
    () => ({
      limit: pageSize,
      offset,
      tracker_id: selectedTrackerId !== 0 ? selectedTrackerId : undefined,
      source: selectedSource !== "all" ? selectedSource : undefined,
      contains: containsFields.length ? containsFields : undefined,
      missing: missingFields.length ? missingFields : undefined,
    }),
    [pageSize, offset, selectedTrackerId, selectedSource, containsFields, missingFields]
  );
  const currentCacheKey = `datapoints:${JSON.stringify(currentParams)}`;

  const countParams = useMemo(
    () => ({
      tracker_id: selectedTrackerId !== 0 ? selectedTrackerId : undefined,
      source: selectedSource !== "all" ? selectedSource : undefined,
      contains: containsFields.length ? containsFields : undefined,
      missing: missingFields.length ? missingFields : undefined,
    }),
    [selectedTrackerId, selectedSource, containsFields, missingFields]
  );
  const currentCountKey = `datapoints_count:${JSON.stringify(countParams)}`;

  const {
    data: datapoints = [],
    isLoading: isPointsLoading,
    isPlaceholderData: isPointsPlaceholder,
    refetch: refetchPoints,
    setData: setDatapoints,
  } = useQuery<TrackerDataPoint[]>(
    currentCacheKey,
    () => listDataPoints(currentParams),
    { keepPreviousData: true }
  );

  const {
    data: totalCount = null,
    isPlaceholderData: isCountPlaceholder,
    refetch: refetchCount,
  } = useQuery<number | null>(
    currentCountKey,
    () => getDataPointsCount(countParams).catch(() => null),
    { keepPreviousData: true }
  );

  // Only the Refresh button dims the table. Background refetches after an
  // edit or delete swap the rows in quietly.
  const [isUpdating, setIsUpdating] = useState(false);
  const isLoading = isPointsLoading;

  // After a filter or page change, the previous rows stay up until the new
  // ones arrive. They're dimmed only if that takes a moment, so a quick
  // response just swaps them.
  const showPending = useDelayedFlag(isPointsPlaceholder);
  // The rows on screen aren't this page's yet, so the deep link can't search them.
  const isPointsPending = isPointsLoading || isPointsPlaceholder;

  // The first load's skeleton has as many rows as the page will.
  const skeletonRows =
    totalCount !== null ? Math.max(1, Math.min(pageSize, totalCount - offset)) : pageSize;

  // Expansion & Deep-link focus
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  // Modal & Toast State
  const [deletingDatapoint, setDeletingDatapoint] =
    useState<TrackerDataPoint | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const toast = useToast();

  const handledDeepLinkRef = useRef<string | null>(null);

  const addToast = useCallback(
    ({ type, title, message }: { type: "success" | "error" | "info"; title?: string; message: string }) => {
      const fullMsg = title ? `${title}: ${message}` : message;
      if (type === "success") toast.success(fullMsg);
      else if (type === "error") toast.error(fullMsg);
      else toast.info(fullMsg);
    },
    [toast]
  );

  // Selection persists across pages and filters, so one action can cover
  // rows from several pages.
  const selection = useSelection<TrackerDataPoint>(datapointKey);
  const { toggle: toggleSelected, setMany: setManySelected, update: updateSelection } = selection;
  const datapointsRef = useRef(datapoints);
  useEffect(() => {
    datapointsRef.current = datapoints;
  });
  const handleToggleSelect = useCallback(
    (dp: TrackerDataPoint, shiftKey: boolean) =>
      toggleSelected(dp, shiftKey ? datapointsRef.current.filter(isEditable) : undefined),
    [toggleSelected]
  );
  const selectedOnPage = datapoints.filter((dp) => selection.selected.has(datapointKey(dp))).length;

  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const handleSelectAllMatching = async () => {
    setIsSelectingAll(true);
    try {
      const all = await listAllDataPoints(countParams);
      setManySelected(all.filter(isEditable), true);
    } catch (err) {
      console.error("Failed to select all datapoints", err);
      addToast({ type: "error", message: "Couldn't load every matching datapoint to select." });
    } finally {
      setIsSelectingAll(false);
    }
  };

  const describePoint = useCallback(
    (point: DataPointKey) =>
      `${trackerMap.get(point.tracker_id)?.name ?? `Tracker #${point.tracker_id}`} at ${formatDate(point.timestamp, true)}`,
    [trackerMap]
  );
  // Whether a row belongs under the current filters. The tracker filter is
  // left out, since no bulk action changes a row's tracker.
  const matchesFilters = useCallback(
    (dp: TrackerDataPoint) =>
      (selectedSource === "all" || dp.source === selectedSource) &&
      containsFields.every((f) => dp[f] != null) &&
      missingFields.every((f) => dp[f] == null),
    [selectedSource, containsFields, missingFields]
  );
  const bulk = useDatapointBulkActions({
    selected: selection.selected,
    updateSelection,
    setDatapoints,
    describePoint,
    onSuccess: useCallback((message: string) => addToast({ type: "success", message }), [addToast]),
    onError: useCallback((message: string) => addToast({ type: "error", message }), [addToast]),
    onAffected: useCallback(
      (keys: ReadonlySet<string>) => setExpandedKey((prev) => (prev && keys.has(prev) ? null : prev)),
      []
    ),
    stillMatches: matchesFilters,
  });

  const handleRefresh = useCallback(async () => {
    setIsUpdating(true);
    try {
      queryCache.invalidatePrefix("datapoints:");
      queryCache.invalidatePrefix("datapoints_count:");
      queryCache.invalidatePrefix("trackers");
      queryCache.invalidatePrefix("trackers_with_stats");

      await Promise.all([
        refetchTrackers(true),
        refetchPoints(true),
        refetchCount(true),
      ]);
    } catch (err) {
      console.error("Failed to refresh datapoints", err);
      addToast({
        type: "error",
        title: "Refresh Error",
        message: "Failed to reload datapoints from server",
      });
    } finally {
      setIsUpdating(false);
    }
  }, [refetchTrackers, refetchPoints, refetchCount, addToast]);

  // Synchronize URL search params. Anything not in `changes` keeps its
  // current value.
  const syncUrlParams = useCallback(
    (changes: Partial<UrlFilters>, preserveTimestamp = false) => {
      const next: UrlFilters = {
        trackerId: selectedTrackerId,
        page,
        limit: pageSize,
        source: selectedSource,
        contains: containsFields,
        missing: missingFields,
        ...changes,
      };
      if (changes.limit !== undefined) rememberParam(PAGE_SIZE_KEY, PAGE_PARAM, changes.limit);
      updateSearch(
        (params) => {
          const setOrDelete = (name: string, value: string, isDefault: boolean) => {
            if (isDefault) params.delete(name);
            else params.set(name, value);
          };
          setOrDelete("tracker_id", String(next.trackerId), next.trackerId <= 0);
          setOrDelete("source", next.source, next.source === "all");
          setOrDelete("contains", next.contains.join(","), next.contains.length === 0);
          setOrDelete("missing", next.missing.join(","), next.missing.length === 0);
          setOrDelete("page", String(next.page), next.page <= 1);
          setOrDelete("limit", String(next.limit), next.limit === DEFAULT_PAGE_SIZE);

          if (!preserveTimestamp) {
            params.delete("timestamp");
            params.delete("point_source");
          }
        },
        "replace"
      );
    },
    [updateSearch, selectedTrackerId, page, pageSize, selectedSource, containsFields, missingFields]
  );

  // After deleting rows, the page you were on may no longer exist.
  useEffect(() => {
    if (totalCount === null || isCountPlaceholder) return;
    const lastPage = Math.max(1, Math.ceil(totalCount / pageSize));
    if (page > lastPage) syncUrlParams({ page: lastPage });
  }, [totalCount, isCountPlaceholder, page, pageSize, syncUrlParams]);

  // 3. Handle Deep-Linked Datapoint (Direct Access to correct page and row)
  useEffect(() => {
    if (!urlTimestamp || !selectedTrackerId) {
      handledDeepLinkRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFocusedKey(null);
      return;
    }

    const linkKey = `${selectedTrackerId}_${urlPointSource ?? ""}_${urlTimestamp}`;
    const targetDate = new Date(urlTimestamp);
    if (isNaN(targetDate.getTime())) return;

    const scrollToRow = (key: string) => {
      let attempts = 0;
      const tryScroll = () => {
        const el = document.getElementById(`datapoint-row-${key}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        } else if (attempts < 6) {
          attempts++;
          setTimeout(tryScroll, 100);
        }
      };
      setTimeout(tryScroll, 150);
    };

    // Check if target is already inside current page's datapoints
    // Fetches the linked point and inserts it into the list. Only possible when
    // the link names its source, since the server needs it to find one point.
    const showSinglePoint = () => {
      if (!urlPointSource) return;
      getSingleDataPoint(selectedTrackerId, urlTimestamp, urlPointSource)
        .then((point) => {
          setDatapoints((prev) => {
            const list = prev ?? [];
            if (list.some((dp) => isSameDatapoint(dp, point))) {
              return list;
            }
            const next = [point, ...list];
            next.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
            return next;
          });
          const pointKey = datapointKey(point);
          setExpandedKey(pointKey);
          setFocusedKey(pointKey);
          scrollToRow(pointKey);
        })
        .catch(() => {
          addToast({
            type: "error",
            title: "Datapoint Not Found",
            message: "The requested datapoint could not be retrieved.",
          });
        });
    };

    // Chart points are often downsampled, so match the nearest timestamp and,
    // when the link names one, the source.
    const found = datapoints.find(
      (dp) =>
        dp.tracker_id === selectedTrackerId &&
        (!urlPointSource || dp.source === urlPointSource) &&
        Math.abs(dp.timestamp.getTime() - targetDate.getTime()) < 1500
    );

    if (found) {
      if (handledDeepLinkRef.current !== linkKey) {
        handledDeepLinkRef.current = linkKey;
        const matchKey = datapointKey(found);
        setExpandedKey(matchKey);
        setFocusedKey(matchKey);
        scrollToRow(matchKey);
      }
    } else if (!isPointsPending) {
      // Datapoint is not on the current page.
      // Determine which page this datapoint actually belongs to in reverse-chronological order:
      getDataPointsCount({ ...countParams, from: targetDate })
        .then((newerCount) => {
          // newerCount is the count of items with timestamp >= targetDate
          const targetPage = Math.max(
            1,
            Math.floor((newerCount - 1) / pageSize) + 1
          );

          if (targetPage !== page) {
            // Navigate directly to the page containing this datapoint!
            setExpandedKey(null);
            syncUrlParams({ page: targetPage }, true);
          } else {
            // Already on the target page but not in the list: fetch it directly
            handledDeepLinkRef.current = linkKey;
            showSinglePoint();
          }
        })
        .catch((err) => {
          console.error("Failed to determine datapoint page", err);
          handledDeepLinkRef.current = linkKey;
          showSinglePoint();
        });
    }
  }, [
    urlTimestamp,
    selectedTrackerId,
    datapoints,
    isPointsPending,
    page,
    pageSize,
    countParams,
    urlPointSource,
    syncUrlParams,
    addToast,
    setDatapoints,
  ]);

  // Changing a filter or the page size starts again from page 1.
  const handleFilterChange = (changes: Partial<UrlFilters>) => {
    setExpandedKey(null);
    syncUrlParams({ page: 1, ...changes });
  };

  const handleClearFilters = () =>
    handleFilterChange({ trackerId: 0, source: "all", contains: [], missing: [] });

  const handlePageChange = (newPage: number) => {
    setExpandedKey(null);
    syncUrlParams({ page: newPage });
  };

  const handleToggleExpand = useCallback((dp: TrackerDataPoint) => {
    const key = datapointKey(dp);
    setExpandedKey((prev) => (prev === key ? null : key));
  }, []);

  // Save Datapoint
  const handleSaveDatapoint = async (
    datapoint: TrackerDataPoint,
    updated: UpdateDataPointInput
  ) => {
    if (datapoint.source === "aggregated") return;
    await updateDataPoint(datapoint.tracker_id, datapoint.timestamp, datapoint.source, updated);

    // Update state locally
    setDatapoints((prev) =>
      (prev ?? []).map((dp) =>
        isSameDatapoint(dp, datapoint) ? { ...dp, ...updated } : dp
      )
    );
    if (selection.selected.has(datapointKey(datapoint))) {
      updateSelection([], [{ ...datapoint, ...updated }]);
    }

    addToast({
      type: "success",
      title: "Datapoint Saved",
      message: "The datapoint metrics have been updated successfully.",
    });
  };

  // Delete Datapoint
  const handleConfirmDelete = async () => {
    if (!deletingDatapoint || deletingDatapoint.source === "aggregated") return;
    setIsDeleting(true);

    try {
      await deleteDataPoint(
        deletingDatapoint.tracker_id,
        deletingDatapoint.timestamp,
        deletingDatapoint.source
      );

      setDatapoints((prev) =>
        (prev ?? []).filter((dp) => !isSameDatapoint(dp, deletingDatapoint))
      );
      updateSelection([datapointKey(deletingDatapoint)]);

      setDeletingDatapoint(null);

      addToast({
        type: "success",
        title: "Datapoint Deleted",
        message: "The datapoint has been permanently removed.",
      });

      // Refetch count
      refetchCount(true);
    } catch (err) {
      console.error("Failed to delete datapoint", err);
      addToast({
        type: "error",
        title: "Delete Failed",
        message: "Failed to delete datapoint from backend.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 ${BATCH_BAR_SPACE_CLASS} space-y-6`}>
      {/* Only after an in-app link here, not from the navbar */}
      <BackLink />
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Datapoints
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            History of recorded tracker snapshots, ratio changes, and upload/download events
          </p>
        </div>

        {totalCount !== null && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100/80 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-300 self-start sm:self-auto shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            <span>
              {totalCount.toLocaleString()} total{" "}
              {totalCount === 1 ? "record" : "records"}
            </span>
          </div>
        )}
      </div>

      {/* Toolbar Controls */}
      <DatapointsToolbar
        trackers={trackers}
        selectedTrackerId={selectedTrackerId}
        onTrackerChange={(trackerId) => handleFilterChange({ trackerId })}
        selectedSource={selectedSource}
        onSourceChange={(source) => handleFilterChange({ source })}
        containsFields={containsFields}
        missingFields={missingFields}
        onFieldsChange={(contains, missing) => handleFilterChange({ contains, missing })}
        onClearFilters={handleClearFilters}
        pageSize={pageSize}
        onPageSizeChange={(limit) => handleFilterChange({ limit })}
        onRefresh={handleRefresh}
        isLoading={isUpdating || showPending}
      />

      {/* Main Datapoints Table */}
      <div
        aria-busy={isPointsPlaceholder || isUpdating}
        className={`transition-opacity duration-150 ${
          isUpdating || showPending ? "opacity-60" : "opacity-100"
        } ${isPointsPlaceholder ? "pointer-events-none" : ""}`}
      >
        <DatapointsTable
          datapoints={datapoints}
          trackerMap={trackerMap}
          expandedKey={expandedKey}
          focusedKey={focusedKey}
          isLoading={isLoading}
          skeletonRows={skeletonRows}
          selected={selection.selected}
          pendingKeys={bulk.pendingKeys}
          leavingKeys={bulk.leavingKeys}
          failedKey={bulk.failedKey}
          slide={bulk.slide}
          onToggleExpand={handleToggleExpand}
          onToggleSelect={handleToggleSelect}
          onSelectPage={(on) => setManySelected(datapoints.filter(isEditable), on)}
          onSaveDatapoint={handleSaveDatapoint}
          onDeleteDatapoint={setDeletingDatapoint}
          onResetFilter={
            selectedTrackerId !== 0 ||
            selectedSource !== "all" ||
            containsFields.length > 0 ||
            missingFields.length > 0
              ? handleClearFilters
              : undefined
          }
        />
      </div>

      {/* Pagination Footer */}
      <DatapointsPagination
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        currentCount={datapoints.length}
        onPageChange={handlePageChange}
        isLoading={isUpdating}
      />

      <DatapointsBatchBar
        selected={selection.selected}
        notShownCount={selection.count - selectedOnPage}
        matchingCount={totalCount}
        onSelectAllMatching={handleSelectAllMatching}
        isSelectingAll={isSelectingAll}
        trackerMap={trackerMap}
        isRunning={bulk.isRunning}
        onRun={bulk.run}
        onClear={selection.clear}
      />

      {/* Delete Confirmation Modal */}
      {deletingDatapoint && (
        <DeleteDatapointDialog
          isOpen={true}
          datapoint={deletingDatapoint}
          tracker={trackerMap.get(deletingDatapoint.tracker_id)}
          isDeleting={isDeleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingDatapoint(null)}
        />
      )}
    </div>
  );
}
