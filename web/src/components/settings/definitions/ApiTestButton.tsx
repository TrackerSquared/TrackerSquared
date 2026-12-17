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

// The Test button in a step's Response section. It opens a panel for running
// the draft's steps, up to this one, against a tracker; the responses then show
// in the Response section. The panel closes once a fetch works, and on a click
// elsewhere on the page or Escape, but not on clicks in its own dropdowns,
// which are portalled outside it.
export function ApiTestButton(props: ApiTestProps) {
    const { preview } = props;
    const running = preview.runningSince !== null;
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    // Follows the button when the page scrolls, rather than closing.
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const rect = buttonRef.current?.getBoundingClientRect();
            if (!rect) return;
            const left = Math.max(8, Math.min(rect.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - 8));
            setPosition({ top: rect.bottom + 6, left });
        };
        place();
        window.addEventListener("scroll", place, true);
        window.addEventListener("resize", place);
        return () => {
            window.removeEventListener("scroll", place, true);
            window.removeEventListener("resize", place);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node;
            if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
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
    }, [open]);

    const fetchAndClose = async () => {
        if (await preview.runFetch()) setOpen(false);
    };

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                aria-haspopup="dialog"
                title="Fetch this step's response from a tracker"
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    open ? "bg-accent-soft border-accent-line text-accent-strong" : "bg-surface border-line-strong text-fg-secondary hover:text-fg"
                }`}
            >
                {running && <SpinnerIcon className="w-3.5 h-3.5" />}
                Test
                <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open &&
                position &&
                createPortal(
                    <motion.div
                        ref={panelRef}
                        role="dialog"
                        aria-label="Test the steps"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.12 }}
                        style={{ position: "fixed", top: position.top, left: position.left, width: PANEL_WIDTH }}
                        className="z-[60] rounded-xl bg-surface border border-line shadow-xl p-4 max-h-[80vh] overflow-y-auto"
                    >
                        <ApiTestPanel {...props} onFetch={fetchAndClose} />
                    </motion.div>,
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
        <div className="space-y-3">
            <p className="text-2xs text-fg-muted">
                Sends this step to a tracker and shows what it sends back. Nothing is saved.
            </p>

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
                    <label className={FIELD_LABEL}>Tracker</label>
                    <TrackerSelect
                        value={preview.trackerSlug}
                        onChange={preview.setTrackerSlug}
                        items={preview.trackerItems}
                        placeholder="Choose a tracker"
                        searchable
                        disabled={running}
                        aria-label="Tracker to fetch from"
                    />
                    <p className="text-3xs text-fg-subtle mt-1">Uses its URL and saved credentials.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3">
                    <div>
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
                        <SecretInput id="preview-key" name="preview-key" value={preview.apiKey} onChange={(e) => preview.setApiKey(e.target.value)} mono />
                    </div>
                    <p className="text-3xs text-fg-subtle -mt-1">Sent for this fetch only, never saved.</p>
                </div>
            )}

            <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" onClick={onFetch} busy={running}>
                        {running ? "Fetching..." : `Fetch '${stepNames[activeStepIndex]}'`}
                    </Button>
                    <StepWaitButton steps={before.length + 1} runningSince={preview.runningSince} />
                </div>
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
