import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../../api/queries";
import { previewFetch, previewProcess } from "../../../api/definitions";
import { getApiErrorMessage } from "../../../api/client";
import type { StepDef } from "../../../types/tracker";
import type { PreviewFetchStep, PreviewProcessStep, PreviewSource } from "../../../types/definitionPreview";
import { formToCustomMetrics, type CustomMetricDefFormItem } from "../../../utils/definitions";
import { formStepsToDefs, type StepFormState } from "./definitionTypes";

export type SourceMode = "tracker" | "url";

// The last fetch: the steps as sent, and what came back for each until the
// run stopped.
export interface FetchResult {
    sent: StepDef[];
    steps: PreviewFetchStep[];
}

interface UseApiPreviewArgs {
    steps: StepFormState[];
    activeStepIndex: number;
    customMetrics: CustomMetricDefFormItem[];
    // The definition being edited, or null for a new one. A tracker using it is
    // offered first, since it already has the right URL and credentials.
    definitionSlug: string | null;
    defaultUrls: string[];
}

// Processing waits this long after the last edit, so typing a path doesn't
// send a request per key.
const PROCESS_DELAY_MS = 400;

function draftSteps(steps: StepFormState[], customMetrics: CustomMetricDefFormItem[]): { defs: StepDef[] } | { error: string } {
    try {
        return { defs: formStepsToDefs(steps, formToCustomMetrics(customMetrics)) };
    } catch (err) {
        return { error: err instanceof Error ? err.message : "The steps aren't complete." };
    }
}

const sameExports = (a: Record<string, string> | undefined, b: Record<string, string> | undefined) =>
    JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());

// Testing a draft definition's steps against a tracker: where to fetch from,
// the last fetch, and what the server reads from it with the steps as they are
// now. Shared by the Test section and the response views.
export function useApiPreview({ steps, activeStepIndex, customMetrics, definitionSlug, defaultUrls }: UseApiPreviewArgs) {
    const { data: trackers } = useQuery(queries.trackers.list());
    const ownTracker = trackers?.find((t) => t.slug === definitionSlug);
    // Trackers on this definition first, then the rest by name.
    const trackerItems = [...(trackers ?? [])]
        .sort((a, b) => Number(b.slug === definitionSlug) - Number(a.slug === definitionSlug) || a.name.localeCompare(b.name))
        .map((t) => ({ value: t.slug, name: t.name, slug: t.slug, description: t.url }));

    // Until chosen, a tracker on this definition if there is one, else a URL.
    const [chosenMode, setMode] = useState<SourceMode | null>(null);
    const mode: SourceMode = chosenMode ?? (ownTracker ? "tracker" : "url");
    const [chosenTracker, setTrackerSlug] = useState<string | null>(null);
    const trackerSlug = chosenTracker ?? ownTracker?.slug ?? "";
    const [baseUrl, setBaseUrl] = useState(defaultUrls.find((u) => u.trim()) ?? "");
    const [username, setUsername] = useState("");
    const [apiKey, setApiKey] = useState("");

    const [result, setResult] = useState<FetchResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [runningSince, setRunningSince] = useState<number | null>(null);

    // The draft as it is now, for processing and for spotting stale responses.
    const draft = useMemo(() => draftSteps(steps, customMetrics), [steps, customMetrics]);
    const draftDefs = "defs" in draft ? draft.defs : null;
    // Only the fetched steps are processed, one body each. The key changes only
    // when what would be sent changes.
    const processKey = result && draftDefs ? JSON.stringify(draftDefs.slice(0, result.steps.length)) : null;
    const [processed, setProcessed] = useState<PreviewProcessStep[] | null>(null);
    const [processError, setProcessError] = useState<string | null>(null);

    useEffect(() => {
        if (!result || processKey === null) return;
        const defs = JSON.parse(processKey) as StepDef[];
        // A step that didn't send JSON has nothing to read: send null for it.
        const bodies = result.steps.map((s) => (s.json === undefined ? null : s.json));
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const read = await previewProcess(defs, bodies);
                if (cancelled) return;
                setProcessed(read);
                setProcessError(null);
            } catch (err) {
                if (!cancelled) setProcessError(getApiErrorMessage(err, "Couldn't read the fields from the responses."));
            }
        }, PROCESS_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [result, processKey]);

    // Why the response for step i no longer matches the draft: its request or
    // an earlier one changed, or an earlier step now exports something else, so
    // this step would be sent differently.
    const staleReason = (i: number): string | null => {
        if (!result || !draftDefs) return null;
        for (let j = 0; j <= i && j < result.sent.length; j++) {
            const now = draftDefs[j];
            if (!now) return "the step has been removed";
            if (JSON.stringify(now.request) !== JSON.stringify(result.sent[j].request)) {
                return j === i ? "its request has changed" : `step '${now.name}' has changed`;
            }
            if (j < i && processed?.[j] && !sameExports(processed[j].exports, result.steps[j]?.exports)) {
                return `step '${now.name}' now exports different values`;
            }
        }
        return null;
    };

    // Fetches every step up to the one being edited. Resolves true when the
    // tracker was asked; false when the input or the request failed.
    const fetchCount = activeStepIndex + 1;
    const runFetch = async (): Promise<boolean> => {
        setError(null);
        if (!draftDefs) {
            setError("error" in draft ? draft.error : "The steps aren't complete.");
            return false;
        }
        const sent = draftDefs.slice(0, fetchCount);
        let source: PreviewSource;
        if (mode === "tracker") {
            if (!trackerSlug) {
                setError("Choose a tracker to fetch from.");
                return false;
            }
            source = { tracker_slug: trackerSlug };
        } else {
            if (!baseUrl.trim() || !apiKey.trim()) {
                setError("Enter the tracker's URL and an API key to sign in with.");
                return false;
            }
            const credentials: { username?: string; api_key: string } = { api_key: apiKey.trim() };
            if (username.trim()) credentials.username = username.trim();
            source = { base_url: baseUrl.trim(), credentials };
        }

        setRunningSince(Date.now());
        try {
            setResult({ sent, steps: await previewFetch(source, sent) });
            setProcessed(null);
            return true;
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't fetch the responses."));
            return false;
        } finally {
            setRunningSince(null);
        }
    };

    return {
        trackerItems,
        mode,
        setMode,
        trackerSlug,
        setTrackerSlug,
        baseUrl,
        setBaseUrl,
        username,
        setUsername,
        apiKey,
        setApiKey,
        fetchCount,
        runFetch,
        runningSince,
        error,
        result,
        // Why what the server reads can't be shown: the draft is incomplete, or processing failed.
        processProblem: "error" in draft ? `Can't check yet: ${draft.error}` : processError,
        processed,
        staleReason,
    };
}

export type ApiPreview = ReturnType<typeof useApiPreview>;
