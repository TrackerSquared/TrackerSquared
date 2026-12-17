import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../../api/queries";
import { previewFetch } from "../../../api/definitions";
import { getApiErrorMessage } from "../../../api/client";
import type { StepDef } from "../../../types/tracker";
import type { PreviewFetchStep, PreviewSource } from "../../../types/definitionPreview";
import { formToCustomMetrics, type CustomMetricDefFormItem } from "../../../utils/definitions";
import { formStepsToDefs, type StepFormState } from "./definitionTypes";
import { JsonTree } from "./JsonTree";
import { TrackerSelect } from "../../common/TrackerSelect";
import { StepWaitButton } from "../../common/StepWaitButton";
import { SecretInput } from "../../../ui/tracker-settings/SecretInput";
import { Alert } from "../../ui/Alert";
import { Button, IconButton } from "../../ui/Button";
import { XIcon } from "../../ui/icons";
import { inputClass } from "../../ui/formStyles";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";

type SourceMode = "tracker" | "url";

// The last fetch: the steps as sent, and what came back for each until the
// run stopped.
interface FetchResult {
    sent: StepDef[];
    steps: PreviewFetchStep[];
}

interface ApiResponsePanelProps {
    steps: StepFormState[];
    activeStepIndex: number;
    setActiveStepIndex: (idx: number) => void;
    customMetrics: CustomMetricDefFormItem[];
    // The definition being edited, or null for a new one. A tracker using it is
    // offered first, since it already has the right URL and credentials.
    definitionSlug: string | null;
    defaultUrls: string[];
    onClose: () => void;
}

const FIELD_LABEL = "block text-2xs font-semibold text-fg-muted mb-1";

// Runs the draft's steps, up to the one being edited, against a tracker and
// shows what each sent back, exactly as the server got it.
export function ApiResponsePanel({
    steps,
    activeStepIndex,
    setActiveStepIndex,
    customMetrics,
    definitionSlug,
    defaultUrls,
    onClose,
}: ApiResponsePanelProps) {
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

    const fetchCount = activeStepIndex + 1;

    const handleFetch = async () => {
        setError(null);
        let sent: StepDef[];
        try {
            sent = formStepsToDefs(steps.slice(0, fetchCount), formToCustomMetrics(customMetrics));
        } catch (err) {
            setError(err instanceof Error ? err.message : "The steps aren't complete.");
            return;
        }
        let source: PreviewSource;
        if (mode === "tracker") {
            if (!trackerSlug) {
                setError("Choose a tracker to fetch from.");
                return;
            }
            source = { tracker_slug: trackerSlug };
        } else {
            if (!baseUrl.trim() || !apiKey.trim()) {
                setError("Enter the tracker's URL and an API key to sign in with.");
                return;
            }
            const credentials: { username?: string; api_key: string } = { api_key: apiKey.trim() };
            if (username.trim()) credentials.username = username.trim();
            source = { base_url: baseUrl.trim(), credentials };
        }

        setRunningSince(Date.now());
        try {
            setResult({ sent, steps: await previewFetch(source, sent) });
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't fetch the responses."));
        } finally {
            setRunningSince(null);
        }
    };

    const running = runningSince !== null;
    const shown = result?.steps[activeStepIndex];

    return (
        <section className="p-4 sm:p-5 rounded-2xl border border-accent-line bg-surface space-y-4" aria-label="API response">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h5 className="text-xs font-bold text-fg uppercase tracking-wider">API Response</h5>
                    <p className="text-2xs text-fg-muted mt-0.5">
                        Runs the steps up to this one against a tracker and shows what it sends back. Nothing is saved.
                    </p>
                </div>
                <IconButton size="sm" aria-label="Close the API response" icon={<XIcon />} onClick={onClose} />
            </div>

            <div className="space-y-3">
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Fetch from">
                    {(
                        [
                            ["tracker", "A tracker you've added"],
                            ["url", "A URL and API key"],
                        ] as const
                    ).map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={mode === value}
                            onClick={() => setMode(value)}
                            disabled={running}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                mode === value
                                    ? "bg-accent-soft border-accent-line text-accent-strong"
                                    : "bg-raised border-line-strong text-fg-muted hover:text-fg"
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {mode === "tracker" ? (
                    <div className="max-w-sm">
                        <label className={FIELD_LABEL}>Tracker</label>
                        <TrackerSelect
                            value={trackerSlug}
                            onChange={setTrackerSlug}
                            items={trackerItems}
                            placeholder="Choose a tracker"
                            searchable
                            disabled={running}
                            aria-label="Tracker to fetch from"
                        />
                        <p className="text-3xs text-fg-subtle mt-1">Uses its URL and saved credentials.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label htmlFor="preview-url" className={FIELD_LABEL}>Tracker URL</label>
                            <input
                                id="preview-url"
                                type="url"
                                value={baseUrl}
                                onChange={(e) => setBaseUrl(e.target.value)}
                                placeholder="https://tracker.example"
                                disabled={running}
                                className={`${inputClass("sm")} w-full font-mono`}
                            />
                        </div>
                        <div>
                            <label htmlFor="preview-username" className={FIELD_LABEL}>Username</label>
                            <input
                                id="preview-username"
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="Optional"
                                disabled={running}
                                autoComplete="off"
                                className={`${inputClass("sm")} w-full`}
                            />
                        </div>
                        <div>
                            <label htmlFor="preview-key" className={FIELD_LABEL}>API key</label>
                            <SecretInput id="preview-key" name="preview-key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} mono />
                        </div>
                        <p className="sm:col-span-3 text-3xs text-fg-subtle -mt-1">Sent for this fetch only, never saved.</p>
                    </div>
                )}

                <div className="flex items-center gap-2">
                    <Button variant="primary" size="sm" onClick={handleFetch} busy={running}>
                        {running ? "Fetching..." : fetchCount === 1 ? "Fetch step 1" : `Fetch steps 1–${fetchCount}`}
                    </Button>
                    <StepWaitButton steps={fetchCount} runningSince={runningSince} />
                </div>
                {error && <Alert tone="error">{error}</Alert>}
            </div>

            {result && (
                <div className="pt-4 border-t border-line space-y-3">
                    <div className="flex flex-wrap gap-1.5" aria-label="Fetched steps">
                        {result.sent.map((step, idx) => {
                            const fetched = result.steps[idx];
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setActiveStepIndex(idx)}
                                    aria-current={idx === activeStepIndex}
                                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-2xs font-semibold border cursor-pointer ${
                                        idx === activeStepIndex ? "border-accent-line bg-accent-soft text-accent-strong" : "border-line text-fg-muted hover:text-fg"
                                    }`}
                                >
                                    <span className="font-mono">{step.name}</span>
                                    <StatusChip step={fetched} />
                                </button>
                            );
                        })}
                    </div>
                    <StepResponse
                        step={shown}
                        index={activeStepIndex}
                        sentCount={result.sent.length}
                        stoppedAt={result.steps.length < result.sent.length ? result.steps[result.steps.length - 1] : undefined}
                    />
                </div>
            )}
        </section>
    );
}

function StatusChip({ step }: { step: PreviewFetchStep | undefined }) {
    if (!step) return <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>not sent</span>;
    if (step.status === undefined) return <span className={`${CHIP_CLASS} bg-danger-soft text-danger-strong ring-danger-line`}>failed</span>;
    const ok = step.status >= 200 && step.status < 300 && !step.error;
    return (
        <span className={`${CHIP_CLASS} ${ok ? "bg-success-soft text-success-strong ring-success-line" : "bg-danger-soft text-danger-strong ring-danger-line"}`}>
            {step.status}
        </span>
    );
}

interface StepResponseProps {
    step: PreviewFetchStep | undefined;
    index: number;
    sentCount: number;
    // The step the run stopped at, when it stopped early.
    stoppedAt: PreviewFetchStep | undefined;
}

function StepResponse({ step, index, sentCount, stoppedAt }: StepResponseProps) {
    if (!step) {
        const text =
            index >= sentCount
                ? "This step wasn't in the last fetch. Fetch again to include it."
                : `The run stopped at step '${stoppedAt?.name}', so this step wasn't sent.`;
        return <p className="text-xs text-fg-muted">{text}</p>;
    }

    const exports = Object.entries(step.exports ?? {});
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-muted">
                {step.content_type && <span className="font-mono">{step.content_type}</span>}
                {exports.length > 0 && (
                    <span>
                        Exported{" "}
                        {exports.map(([key, value], i) => (
                            <span key={key} className="font-mono">
                                {i > 0 && ", "}
                                <span className="text-fg-secondary">{key}</span> = {value}
                            </span>
                        ))}
                    </span>
                )}
            </div>
            {step.error && <Alert tone="error">{step.error}</Alert>}
            {step.json !== undefined ? (
                <div className="max-h-[32rem] overflow-auto rounded-xl border border-line bg-well p-3">
                    <JsonTree value={step.json} />
                </div>
            ) : step.text !== undefined ? (
                <div className="space-y-1.5">
                    <p className="text-2xs text-fg-muted">The tracker didn't send JSON, so no fields can be read from this step.</p>
                    <pre className="max-h-[32rem] overflow-auto rounded-xl border border-line bg-well p-3 text-xs font-mono text-fg-secondary whitespace-pre-wrap break-all">
                        {step.text || "(empty)"}
                    </pre>
                </div>
            ) : null}
        </div>
    );
}
