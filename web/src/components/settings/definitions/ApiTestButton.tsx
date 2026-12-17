import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { ApiPreview } from "./useApiPreview";
import type { PreviewFetchStep } from "../../../types/definitionPreview";
import { TrackerSelect } from "../../common/TrackerSelect";
import { StepWaitButton } from "../../common/StepWaitButton";
import { SecretInput } from "../../../ui/tracker-settings/SecretInput";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { inputClass } from "../../ui/formStyles";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../../ui/chipStyles";
import { ChevronDownIcon, SpinnerIcon } from "../../ui/icons";

const FIELD_LABEL = "block text-2xs font-semibold text-fg-muted mb-1";

const PANEL_WIDTH = 440;

interface ApiTestProps {
    preview: ApiPreview;
    // Every step's name, in order, for saying which steps a fetch runs.
    stepNames: string[];
    activeStepIndex: number;
    setActiveStepIndex: (idx: number) => void;
}

interface ApiTestButtonProps extends ApiTestProps {
    // Whether the panel is open, held by the Response section so the JSON
    // view's empty state can open it too.
    open: boolean;
    setOpen: (open: boolean) => void;
    // Test's click: fetch, or open the panel when there's nowhere set to fetch
    // from. Shared with the JSON view's empty state.
    onTest: () => void;
}

// The Test button in a step's Response section: a split button. Once there's
// somewhere to fetch from, Test fetches this step straight away; the arrow
// beside it opens a panel for choosing the tracker (or URL and API key), which
// is also where a failed fetch says why. Before then, Test opens that panel.
// The panel sits on the page below the buttons, at its full height. It
// closes once a fetch works, and on a click elsewhere on the page or Escape,
// but not on clicks in its own dropdowns, which are portalled outside it.
export function ApiTestButton({ open, setOpen, onTest, ...props }: ApiTestButtonProps) {
    const { preview, stepNames, activeStepIndex } = props;
    const running = preview.runningSince !== null;
    // On the page rather than the screen, so it scrolls with it.
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
    const groupRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const rect = groupRef.current?.getBoundingClientRect();
            if (!rect) return;
            const left = Math.max(8, Math.min(rect.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - 8));
            setPosition({ top: rect.bottom + 6 + window.scrollY, left: left + window.scrollX });
        };
        place();
        window.addEventListener("resize", place);
        return () => {
            window.removeEventListener("resize", place);
            setPosition(null);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node;
            if (panelRef.current?.contains(target) || groupRef.current?.contains(target)) return;
            // Dropdowns and popovers opened from inside the panel are portalled
            // to <body>, outside the app's root: clicking those keeps it open.
            if (!document.getElementById("root")?.contains(target)) return;
            setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !e.defaultPrevented) setOpen(false);
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open, setOpen]);

    // The panel's own Fetch: closes it once the fetch works.
    const fetchFromPanel = async () => {
        if (await preview.runFetch()) setOpen(false);
    };

    const plan = preview.plan;
    const stepCount = plan && "indices" in plan ? plan.indices.length : 1;
    const testTitle = preview.sourceLabel
        ? `Fetch '${stepNames[activeStepIndex]}' from ${preview.sourceLabel}`
        : "Choose where to fetch this step from";

    return (
        <>
            <div ref={groupRef} className="inline-flex items-center gap-1.5">
                <StepWaitButton steps={stepCount} runningSince={preview.runningSince} />
                <div className="inline-flex rounded-lg border border-line-strong bg-surface overflow-hidden">
                    <button
                        type="button"
                        onClick={onTest}
                        disabled={running}
                        title={testTitle}
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-fg-secondary hover:text-fg hover:bg-muted cursor-pointer disabled:cursor-wait transition-colors"
                    >
                        {running && <SpinnerIcon className="w-3.5 h-3.5" />}
                        Test
                    </button>
                    <button
                        type="button"
                        onClick={() => setOpen(!open)}
                        aria-expanded={open}
                        aria-haspopup="dialog"
                        aria-label="Where to fetch from"
                        title={preview.sourceLabel ? `Fetching from ${preview.sourceLabel}: click to change` : "Choose where to fetch from"}
                        className={`inline-flex items-center px-1.5 border-l border-line-strong cursor-pointer transition-colors ${
                            open ? "bg-accent-soft text-accent-strong" : "text-fg-muted hover:text-fg hover:bg-muted"
                        }`}
                    >
                        <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                    </button>
                </div>
            </div>
            {open &&
                createPortal(
                    // Drawn hidden until placed.
                    <div
                        style={{
                            position: "absolute",
                            top: position?.top ?? 0,
                            left: position?.left ?? 0,
                            width: PANEL_WIDTH,
                            visibility: position ? "visible" : "hidden",
                        }}
                        className="z-[60]"
                    >
                        <motion.div
                            ref={panelRef}
                            role="dialog"
                            aria-label="Where to fetch from"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.12 }}
                            className="rounded-xl bg-surface border border-line shadow-xl p-3"
                        >
                            <ApiTestPanel {...props} onFetch={fetchFromPanel} />
                        </motion.div>
                    </div>,
                    document.body,
                )}
        </>
    );
}

function ApiTestPanel({ preview, stepNames, activeStepIndex, setActiveStepIndex, onFetch }: ApiTestProps & { onFetch: () => void }) {
    const running = preview.runningSince !== null;
    const { plan } = preview;
    // The steps run before this one for the variables it uses.
    const before = plan && "indices" in plan ? plan.indices.filter((i) => i !== activeStepIndex) : [];
    const fetchedIndices = stepNames.map((_, i) => i).filter((i) => preview.runFor(i));

    return (
        <div className="space-y-2.5">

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
                        aria-checked={preview.mode === value}
                        onClick={() => preview.setMode(value)}
                        disabled={running}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                            preview.mode === value
                                ? "bg-accent-soft border-accent-line text-accent-strong"
                                : "bg-raised border-line-strong text-fg-muted hover:text-fg"
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {preview.mode === "tracker" ? (
                <div>
                    <TrackerSelect
                        value={preview.trackerSlug}
                        onChange={preview.setTrackerSlug}
                        items={preview.trackerItems}
                        placeholder="Choose a tracker"
                        searchable
                        disabled={running}
                        aria-label="Tracker to fetch from"
                    />
                    <p className="text-3xs text-fg-subtle mt-1">Uses its URL and saved credentials. Nothing is saved.</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-x-2 gap-y-2">
                    <div className="col-span-2">
                        <label htmlFor="preview-url" className={FIELD_LABEL}>Tracker URL</label>
                        <input
                            id="preview-url"
                            type="url"
                            value={preview.baseUrl}
                            onChange={(e) => preview.setBaseUrl(e.target.value)}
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
                            value={preview.username}
                            onChange={(e) => preview.setUsername(e.target.value)}
                            placeholder="Optional"
                            disabled={running}
                            autoComplete="off"
                            className={`${inputClass("sm")} w-full`}
                        />
                    </div>
                    <div>
                        <label htmlFor="preview-key" className={FIELD_LABEL}>API key</label>
                        <SecretInput
                            id="preview-key"
                            name="preview-key"
                            value={preview.apiKey}
                            onChange={(e) => preview.setApiKey(e.target.value)}
                            size="sm"
                            mono
                        />
                    </div>
                    <p className="col-span-2 text-3xs text-fg-subtle">Sent for this fetch only. Nothing is saved.</p>
                </div>
            )}

            <div className="space-y-1.5">
                <Button variant="primary" size="sm" onClick={onFetch} busy={running}>
                    {running ? "Fetching..." : `Fetch '${stepNames[activeStepIndex]}'`}
                </Button>
                {plan && "error" in plan ? (
                    <p className="text-2xs text-danger-fg">{plan.error}</p>
                ) : (
                    before.length > 0 && (
                        <p className="text-2xs text-fg-muted">
                            Runs {before.map((i) => `'${stepNames[i]}'`).join(", then ")} first, for the variables this step uses.
                        </p>
                    )
                )}
            </div>
            {fetchedIndices.length > 0 && (
                <div className="flex flex-wrap gap-1.5" aria-label="Fetched steps">
                    {fetchedIndices.map((idx) => {
                        const fetched = preview.runFor(idx)?.fetched;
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
                                <span className="font-mono">{stepNames[idx]}</span>
                                <StatusChip step={fetched} />
                                {fetched && preview.staleReason(idx) && (
                                    <span className={`${CHIP_CLASS} bg-warning-soft text-warning-strong ring-warning-line`}>stale</span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
            {preview.error && <Alert tone="error">{preview.error}</Alert>}
        </div>
    );
}

export function StatusChip({ step }: { step: PreviewFetchStep | undefined }) {
    if (!step) return <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>not sent</span>;
    if (step.status === undefined) return <span className={`${CHIP_CLASS} bg-danger-soft text-danger-strong ring-danger-line`}>failed</span>;
    const ok = step.status >= 200 && step.status < 300 && !step.error;
    return (
        <span className={`${CHIP_CLASS} ${ok ? "bg-success-soft text-success-strong ring-success-line" : "bg-danger-soft text-danger-strong ring-danger-line"}`}>
            {step.status}
        </span>
    );
}
