import { queries } from "../../api/queries";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { deleteWebhook, testWebhook } from "../../api/settings";
import { getApiErrorMessage } from "../../api/client";
import type { WebhookServiceType } from "../../types/webhook";
import { detectWebhookService } from "../../types/webhook";
import { AddWebhookForm } from "./AddWebhookForm";
import { SettingsPanelHeader } from "./SettingsPanelHeader";
import { Button } from "../ui/Button";
import { ConfirmIconButton } from "../common/ConfirmIconButton";
import { Collapse } from "../common/Disclosure";
import { CheckIcon, PlusIcon, TrashIcon } from "../ui/icons";
import { Alert } from "../ui/Alert";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../ui/chipStyles";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";

const SERVICE_LABELS: Record<WebhookServiceType, string> = {
    discord: "Discord",
    telegram: "Telegram",
    slack: "Slack",
    gotify: "Gotify",
    pushover: "Pushover",
    ntfy: "ntfy",
    generic: "Webhook",
};

// Keeps the scheme and a few characters at each end, so webhooks can be told
// apart without showing their tokens.
function maskUrl(raw: string): string {
    if (!raw) return "";
    const [scheme, rest] = raw.includes("://") ? raw.split("://", 2) : ["", raw];
    if (rest.length <= 8) return raw;
    return `${scheme ? `${scheme}://` : ""}${rest.slice(0, 4)}••••••••${rest.slice(-4)}`;
}

type Feedback = { ok: boolean; message: string };

// `embedded` leaves out the tab's title row, for showing the webhooks inside
// another page (the welcome wizard) that has its own heading.
export function NotificationsSettingsPanel({ embedded = false }: { embedded?: boolean }) {
    const webhooksQuery = useQuery(queries.webhooks.list());
    const webhooks = webhooksQuery.data ?? [];
    const [isAdding, setIsAdding] = useState(false);
    const [testing, setTesting] = useState<string | null>(null);
    // The last test or delete result for each webhook, cleared after a moment.
    const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
    const [copiedName, setCopiedName] = useState<string | null>(null);
    const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

    useEffect(() => {
        const active = timers.current;
        return () => active.forEach(clearTimeout);
    }, []);

    const later = (fn: () => void, ms: number) => {
        const id = setTimeout(() => {
            timers.current.delete(id);
            fn();
        }, ms);
        timers.current.add(id);
    };

    const showFeedback = (name: string, result: Feedback) => {
        setFeedback((prev) => ({ ...prev, [name]: result }));
        later(() => setFeedback((prev) => {
            const next = { ...prev };
            delete next[name];
            return next;
        }), result.ok ? 4000 : 8000);
    };

    const handleTest = async (name: string) => {
        setTesting(name);
        try {
            await testWebhook(name);
            showFeedback(name, { ok: true, message: "Test notification sent." });
        } catch (err) {
            showFeedback(name, { ok: false, message: `Test failed: ${getApiErrorMessage(err, "request failed")}` });
        } finally {
            setTesting(null);
        }
    };

    const handleDelete = async (name: string) => {
        try {
            await deleteWebhook(name);
        } catch (err) {
            showFeedback(name, { ok: false, message: `Couldn't delete: ${getApiErrorMessage(err, "request failed")}` });
        }
    };

    const handleCopy = (name: string, url: string) => {
        navigator.clipboard.writeText(url).then(() => {
            setCopiedName(name);
            later(() => setCopiedName(null), 2000);
        });
    };

    return (
        <div className="space-y-6">
            {!embedded && (
                <SettingsPanelHeader title="Notifications" subtitle="Every notification the app creates is also sent to each webhook here." />
            )}

            <SectionCard
                title="Webhooks"
                badge={!webhooksQuery.isLoading && <CountBadge count={webhooks.length} noun="webhook" />}
                actions={
                    !isAdding && (
                        <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setIsAdding(true)}>
                            Add webhook
                        </Button>
                    )
                }
            >
                <Collapse open={isAdding}>
                    <AddWebhookForm onSaved={() => setIsAdding(false)} onCancel={() => setIsAdding(false)} />
                </Collapse>

                {webhooksQuery.error && <Alert tone="error">Couldn't load webhooks: {getApiErrorMessage(webhooksQuery.error)}</Alert>}

                {webhooksQuery.isLoading ? (
                    <SectionSkeleton />
                ) : webhooks.length === 0 ? (
                    !webhooksQuery.error && !isAdding && (
                        <SectionEmpty message="No webhooks yet. Add one to get notifications in Discord, Telegram, Gotify or anywhere that takes a web request." />
                    )
                ) : (
                    <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
                        {webhooks.map((w) => {
                            const result = feedback[w.name];
                            return (
                                <li key={w.name} className="px-2 py-2.5 space-y-2">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                        <div className="flex-1 min-w-48">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{w.name}</span>
                                                <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}>{SERVICE_LABELS[detectWebhookService(w.url)]}</span>
                                            </div>
                                            <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                                                <span className="font-mono text-slate-400 dark:text-slate-500 truncate">{maskUrl(w.url)}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopy(w.name, w.url)}
                                                    className="inline-flex items-center gap-1 font-semibold text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                                    title="Copy the full URL"
                                                >
                                                    {copiedName === w.name && <CheckIcon className="w-3 h-3" />}
                                                    {copiedName === w.name ? "Copied" : "Copy"}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 ml-auto">
                                            <Button size="sm" onClick={() => handleTest(w.name)} busy={testing === w.name}>
                                                Send test
                                            </Button>
                                            <ConfirmIconButton
                                                quiet
                                                size="sm"
                                                label="Delete webhook"
                                                confirmLabel="Click the tick to confirm deletion"
                                                icon={<TrashIcon />}
                                                onConfirm={() => handleDelete(w.name)}
                                            />
                                        </div>
                                    </div>
                                    {result && <Alert tone={result.ok ? "success" : "error"}>{result.message}</Alert>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </SectionCard>
        </div>
    );
}
