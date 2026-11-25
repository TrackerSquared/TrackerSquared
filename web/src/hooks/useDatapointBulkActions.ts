import { useCallback, useEffect, useRef, useState } from "react";
import type { TrackerDataPoint } from "../types/tracker";
import type { BulkDataAction, DataPointKey } from "../types/datapoints";
import { BulkDataError, bulkUpdateDataPoints } from "../api/datapoints";
import { dataPointsChanged } from "../api/invalidation";
import { holdDataRefresh } from "../lib/liveData";
import { applyToList, applyToRow, isEditable, rowsEmptiedByClear, toDataPointKey } from "../utils/bulkDatapoints";
import { SOURCE_LABELS, datapointKey } from "../utils/sources";

const NONE: ReadonlySet<string> = new Set();
// How long removed rows take to fade before they leave the list.
const FADE_MS = 160;
// How long the rows below take to slide up into the gap.
const SLIDE_MS = 300;
// How long the row a failed action stopped at stays outlined.
const FAILED_MS = 4000;

interface Options {
    selected: ReadonlyMap<string, TrackerDataPoint>;
    updateSelection: (removeKeys: Iterable<string>, upsert?: readonly TrackerDataPoint[]) => void;
    setDatapoints: (update: (prev: TrackerDataPoint[] | undefined) => TrackerDataPoint[]) => void;
    // "Pyx at 1 Oct 2026, 12:00:03", for messages about one point.
    describePoint: (point: DataPointKey) => string;
    onSuccess: (message: string) => void;
    onError: (message: string) => void;
    // Keys of every row the action changed or removed, e.g. to close a drawer.
    onAffected?: (keys: ReadonlySet<string>) => void;
    // Whether a changed row still belongs in the current list, e.g. after
    // moving it out of the source being filtered on. Rows that don't fade out
    // like removed ones, but stay selected.
    stillMatches?: (datapoint: TrackerDataPoint) => boolean;
}

// Runs bulk actions on the selected datapoints and drives the table's
// feedback, so nothing jumps:
// 1. the selected rows dim while the request runs;
// 2. on success, changed rows update in place, removed rows fade out, and the
//    rows below slide up, before the list is refetched in the background;
// 3. on failure nothing changed on the server, so the rows just undim, and
//    the row the server stopped at is outlined.
export function useDatapointBulkActions({
    selected,
    updateSelection,
    setDatapoints,
    describePoint,
    onSuccess,
    onError,
    onAffected,
    stillMatches,
}: Options) {
    const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(NONE);
    const [leavingKeys, setLeavingKeys] = useState<ReadonlySet<string>>(NONE);
    const [failedKey, setFailedKey] = useState<string | null>(null);
    const [slide, setSlide] = useState(false);
    const [isRunning, setIsRunning] = useState(false);

    const timers = useRef<number[]>([]);
    useEffect(() => () => timers.current.forEach(clearTimeout), []);
    // Data events held off while an action's rows animate. Leaving the page
    // mid-animation cancels the timers that would release them, so release
    // them here instead.
    const holds = useRef(new Set<() => void>());
    useEffect(() => {
        const pending = holds.current;
        return () => {
            pending.forEach((release) => release());
            pending.clear();
        };
    }, []);
    const later = (ms: number, fn: () => void) => {
        timers.current.push(window.setTimeout(fn, ms));
    };

    const run = useCallback(
        async (action: BulkDataAction): Promise<boolean> => {
            const rows = [...selected.values()].filter(isEditable);
            if (rows.length === 0) return false;
            const keys = new Set(rows.map(datapointKey));
            const trackerSlugs = rows.map((r) => r.tracker_slug);

            setPendingKeys(keys);
            setFailedKey(null);
            setIsRunning(true);
            // The server announces the change as soon as it commits, which can
            // be before this response arrives. Hold that refresh until the rows
            // have finished moving, or it would replace them mid-animation.
            const hold = holdDataRefresh();
            holds.current.add(hold);
            const release = () => {
                holds.current.delete(hold);
                hold();
            };
            try {
                const count = await bulkUpdateDataPoints(
                    { ...action, points: rows.map(toDataPointKey) },
                    { invalidate: false }
                );

                const removed =
                    action.action === "delete"
                        ? rows
                        : action.action === "clear_fields"
                          ? rowsEmptiedByClear(rows, action.fields)
                          : [];
                const removedKeys = new Set(removed.map(datapointKey));
                const changedKeys = new Set([...keys].filter((k) => !removedKeys.has(k)));
                const changedRows = rows.filter((r) => changedKeys.has(datapointKey(r))).map((r) => applyToRow(r, action)!);
                const leavingKeys = new Set([
                    ...removedKeys,
                    ...changedRows.filter((r) => stillMatches && !stillMatches(r)).map(datapointKey),
                ]);

                // Changed rows update straight away; removed rows stay a moment
                // to fade out.
                setDatapoints((prev) => applyToList(prev ?? [], changedKeys, action));
                setPendingKeys(NONE);
                setLeavingKeys(leavingKeys);
                updateSelection(keys, changedRows);
                onAffected?.(keys);

                const finish = () => {
                    setSlide(true);
                    setDatapoints((prev) => (prev ?? []).filter((dp) => !leavingKeys.has(datapointKey(dp))));
                    setLeavingKeys(NONE);
                    dataPointsChanged(trackerSlugs);
                    release();
                    later(SLIDE_MS, () => setSlide(false));
                };
                if (leavingKeys.size > 0) later(FADE_MS, finish);
                else finish();

                onSuccess(successMessage(action, count, removed.length));
                return true;
            } catch (err) {
                release();
                setPendingKeys(NONE);
                const failed = err instanceof BulkDataError ? err.failedPoint : undefined;
                if (failed) {
                    const key = datapointKey(failed);
                    setFailedKey(key);
                    document.getElementById(`datapoint-row-${key}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                    later(FAILED_MS, () => setFailedKey((current) => (current === key ? null : current)));
                }
                onError(errorMessage(err, action, failed ? describePoint(failed) : null));
                return false;
            } finally {
                setIsRunning(false);
            }
        },
        [selected, updateSelection, setDatapoints, describePoint, onSuccess, onError, onAffected, stillMatches]
    );

    return { run, isRunning, pendingKeys, leavingKeys, failedKey, slide };
}

function plural(n: number, word: string): string {
    return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

function successMessage(action: BulkDataAction, count: number, removed: number): string {
    switch (action.action) {
        case "delete":
            return `Deleted ${plural(count, "datapoint")}.`;
        case "change_source":
            return `Moved ${plural(count, "datapoint")} to ${SOURCE_LABELS[action.source]}.`;
        case "clear_fields": {
            const cleared = `Cleared ${plural(action.fields.length, "field")} on ${plural(count, "datapoint")}.`;
            return removed > 0 ? `${cleared} ${plural(removed, "datapoint")} had no data left and were removed.` : cleared;
        }
    }
}

function errorMessage(err: unknown, action: BulkDataAction, point: string | null): string {
    const status = err instanceof BulkDataError ? err.status : undefined;
    if (point && status === 409 && action.action === "change_source") {
        return `Nothing was changed: ${point} already has a ${SOURCE_LABELS[action.source]} datapoint at the same time.`;
    }
    if (point && status === 404) {
        return `Nothing was changed: the datapoint for ${point} no longer exists. The list has been reloaded.`;
    }
    const detail = err instanceof Error ? err.message : String(err);
    return `Nothing was changed: ${detail}`;
}
