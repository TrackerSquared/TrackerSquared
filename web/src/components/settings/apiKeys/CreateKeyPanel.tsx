import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { AnimatedHeight } from "../../common/AnimatedHeight";
import { createApiKey } from "../../../api/apiKeys";
import { getApiErrorMessage } from "../../../api/client";
import { apiKeysChanged } from "../../../api/invalidation";
import { queries } from "../../../api/queries";
import { groupScopes, matchingPreset, SCOPE_PRESETS } from "../../../utils/apiKeys";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { HELP_CLASS, inputClass } from "../../ui/formStyles";
import { CheckIcon, CopyIcon, WarningIcon } from "../../ui/icons";
import { SectionSkeleton } from "../../ui/SectionCard";

const PANEL_CLASS = "p-4 rounded-xl bg-well border border-line-subtle space-y-4";
const FIELD_LABEL = "block text-xs font-semibold text-fg-secondary";
const CHECKBOX_CLASS = "rounded border-line-emphasis accent-accent focus:ring-focus cursor-pointer";

// What each area of the API covers. The scopes come from the server, so an
// area missing here still shows, just without a description.
const AREA_HELP: Record<string, string> = {
    actions: "One-click fixes offered by notifications, such as setting a join date.",
    automations: "Rules that act on trackers automatically, and which trackers they cover.",
    credentials: "Saved logins and tokens for trackers, Prowlarr and qui.",
    data: "The stats recorded for each tracker, including bulk edits and deletes.",
    definitions: "How each tracker site is read, and its icon. Execute runs a draft definition against a tracker to show its raw responses.",
    groups: "Each tracker's rank history and progression.",
    ingest: "Sending stats in from a browser, as userscripts do.",
    integrations: "Links between trackers and Prowlarr indexers or qui.",
    jobs: "Background jobs and when they last ran.",
    notifications: "In-app notifications. Write marks them read or deletes them.",
    pathways: "Which trackers you could join from the ones you have.",
    settings: "App settings and webhooks. Webhook URLs can contain secrets.",
    sources: "Where each tracker's data comes from, and starting syncs.",
    system: "The server's version.",
    targets: "Goals set for your trackers.",
    trackers: "The trackers you've added: listing, adding, editing and deleting.",
    userscripts: "The list of userscripts the server offers.",
};

// Creating a key, inline in the API keys card. Once made, the form gives way
// to the key itself, which stays until Done since it's never shown again.
// Mounted only while open, so each opening starts afresh.
export function CreateKeyPanel({ onDone }: { onDone: () => void }) {
    const [created, setCreated] = useState<{ name: string; key: string } | null>(null);
    // The form shrinks to the key and the key fades in, rather than swapping in one frame.
    return (
        <AnimatedHeight>
            {created ? (
                <motion.div key="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
                    <RevealKey name={created.name} value={created.key} onDone={onDone} />
                </motion.div>
            ) : (
                <CreateKeyForm onCancel={onDone} onCreated={setCreated} />
            )}
        </AnimatedHeight>
    );
}

interface CreateKeyFormProps {
    onCancel: () => void;
    onCreated: (created: { name: string; key: string }) => void;
}

function CreateKeyForm({ onCancel, onCreated }: CreateKeyFormProps) {
    const nameId = useId();
    const scopesQuery = useQuery(queries.auth.keyScopes());
    const allScopes = useMemo(() => scopesQuery.data ?? [], [scopesQuery.data]);
    const grid = useMemo(() => groupScopes(allScopes), [allScopes]);
    const [name, setName] = useState("");
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const preset = matchingPreset(selected, allScopes);

    const toggle = (scope: string) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(scope)) next.delete(scope);
            else next.add(scope);
            return next;
        });

    // A column header ticks the whole column, or clears it once it's full.
    const columnScopes = (action: string) => grid.areas.map((a) => a.scopes[action]).filter((s): s is string => Boolean(s));
    const toggleColumn = (action: string) => {
        const column = columnScopes(action);
        const full = column.every((s) => selected.has(s));
        setSelected((prev) => {
            const next = new Set(prev);
            for (const s of column) {
                if (full) next.delete(s);
                else next.add(s);
            }
            return next;
        });
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            const { key } = await createApiKey(name, [...selected].sort());
            void apiKeysChanged();
            onCreated({ name, key });
        } catch (err) {
            setError(getApiErrorMessage(err));
            setBusy(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className={PANEL_CLASS} noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="space-y-1 sm:max-w-sm">
                <label htmlFor={nameId} className={FIELD_LABEL}>
                    Name
                </label>
                <input
                    id={nameId}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={`${inputClass("md")} w-full`}
                    placeholder="What will use it"
                    autoComplete="off"
                    autoFocus
                />
            </div>

            <div className="space-y-2">
                <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                        <span className={FIELD_LABEL}>Access</span>
                        <p className={HELP_CLASS}>Start from a preset or tick what it needs. The key can do exactly what's ticked and nothing else.</p>
                    </div>
                    {selected.size > 0 && (
                        <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                            Clear
                        </Button>
                    )}
                </div>

                {scopesQuery.isPending ? (
                    <SectionSkeleton />
                ) : scopesQuery.isError ? (
                    <Alert tone="error">Couldn't load the list of scopes: {getApiErrorMessage(scopesQuery.error)}</Alert>
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            {SCOPE_PRESETS.map((p) => {
                                const active = preset === p.id;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => setSelected(new Set(p.pick(allScopes)))}
                                        className={`px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                                            active ? "bg-accent-soft border-accent-line" : "bg-surface border-line-strong hover:border-line-emphasis"
                                        }`}
                                    >
                                        <span className={`block text-xs font-semibold ${active ? "text-accent-fg" : "text-fg-secondary"}`}>{p.label}</span>
                                        <span className="block text-2xs text-fg-muted leading-snug">{p.help}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-line-subtle bg-surface">
                            <table className="w-full text-xs">
                                <thead className="bg-well text-fg-subtle">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-semibold">Area</th>
                                        {grid.actions.map((action) => {
                                            const column = columnScopes(action);
                                            const ticked = column.filter((s) => selected.has(s)).length;
                                            return (
                                                <th key={action} className="px-2 py-2 w-20">
                                                    <label className="inline-flex items-center gap-1.5 font-semibold capitalize cursor-pointer select-none" title={`Tick or clear every ${action || "use"} scope`}>
                                                        <input
                                                            type="checkbox"
                                                            checked={ticked === column.length}
                                                            ref={(el) => {
                                                                if (el) el.indeterminate = ticked > 0 && ticked < column.length;
                                                            }}
                                                            onChange={() => toggleColumn(action)}
                                                            className={CHECKBOX_CLASS}
                                                        />
                                                        {action || "Use"}
                                                    </label>
                                                </th>
                                            );
                                        })}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line-subtle">
                                    {grid.areas.map(({ area, scopes }) => (
                                        <tr key={area}>
                                            <td className="px-3 py-2">
                                                <span className="block font-semibold text-fg-secondary capitalize">{area}</span>
                                                {AREA_HELP[area] && <span className="block text-2xs text-fg-muted leading-snug">{AREA_HELP[area]}</span>}
                                            </td>
                                            {grid.actions.map((action) => {
                                                const scope = scopes[action];
                                                return (
                                                    <td key={action} className="px-2 py-2 text-center">
                                                        {scope && (
                                                            <input
                                                                type="checkbox"
                                                                aria-label={scope}
                                                                title={scope}
                                                                checked={selected.has(scope)}
                                                                onChange={() => toggle(scope)}
                                                                className={CHECKBOX_CLASS}
                                                            />
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>

            <div className="flex items-center justify-end gap-2">
                <Button onClick={onCancel} disabled={busy}>
                    Cancel
                </Button>
                <Button variant="primary" type="submit" busy={busy} disabled={!name.trim() || selected.size === 0}>
                    Create key
                </Button>
            </div>
        </form>
    );
}

// `key` is reserved by React, so the key itself comes in as `value`.
function RevealKey({ name, value, onDone }: { name: string; value: string; onDone: () => void }) {
    const [copied, setCopied] = useState(false);
    const [copyFailed, setCopyFailed] = useState(false);

    // The tick shows for a moment, then the copy icon comes back for another go.
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(timer);
    }, [copied]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setCopyFailed(false);
        } catch {
            setCopyFailed(true);
        }
    };

    return (
        <div className={PANEL_CLASS}>
            <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                <span className="w-5 h-5 shrink-0 rounded-full bg-success-soft text-success-fg flex items-center justify-center">
                    <CheckIcon className="w-3 h-3" />
                </span>
                "{name}" created
            </p>
            <div className="space-y-1.5">
                {/* One field with Copy on its edge, so the key and its button read as one thing. */}
                <div className="flex items-stretch rounded-xl bg-raised border border-line-strong shadow-2xs overflow-hidden focus-within:ring-2 focus-within:ring-focus">
                    <input
                        readOnly
                        value={value}
                        aria-label="API key"
                        onFocus={(e) => e.target.select()}
                        className="flex-1 min-w-0 px-3 py-2 bg-transparent text-xs font-mono text-fg focus:outline-none"
                    />
                    <button
                        type="button"
                        onClick={copy}
                        aria-label={copied ? "Copied" : "Copy key"}
                        title={copied ? "Copied" : "Copy key"}
                        className={`shrink-0 inline-flex items-center justify-center w-10 border-l border-line-strong cursor-pointer transition-colors hover:bg-muted ${
                            copied ? "text-success-fg" : "text-fg-muted hover:text-accent-fg"
                        }`}
                    >
                        {copied ? <CheckIcon /> : <CopyIcon />}
                    </button>
                </div>
                {copyFailed ? (
                    <p className={`${HELP_CLASS} text-danger-fg`}>Couldn't copy to the clipboard. Select the key and copy it by hand.</p>
                ) : (
                    <p className="flex items-center gap-1.5 text-2xs font-medium text-warning-fg">
                        <WarningIcon className="w-3.5 h-3.5 shrink-0" />
                        Shown only once. Copy it somewhere safe now.
                    </p>
                )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={HELP_CLASS}>
                    Send it as an <code className="font-mono">Authorization: Bearer</code> header, or as <code className="font-mono">?api_key=</code> on the URL.
                </p>
                <Button variant="primary" onClick={onDone}>
                    Done
                </Button>
            </div>
        </div>
    );
}
