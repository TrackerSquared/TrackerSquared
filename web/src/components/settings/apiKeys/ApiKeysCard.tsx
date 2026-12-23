import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { revokeApiKey } from "../../../api/apiKeys";
import { getApiErrorMessage, isNotFoundError } from "../../../api/client";
import { apiKeysChanged } from "../../../api/invalidation";
import { queries } from "../../../api/queries";
import { useNotification } from "../../../context/NotificationContext";
import { useInstalledScripts } from "../../../hooks/useInstalledScripts";
import { useUserscripts } from "../../../hooks/useUserscripts";
import { useNow } from "../../../hooks/useNow";
import type { ApiKey } from "../../../types/apiKeys";
import type { Tracker } from "../../../types/tracker";
import { classifyApiKeys, groupApiKeys, keyFlagLabel, revokedInstalls, type KeyStatus } from "../../../utils/apiKeys";
import { describeUserAgent } from "../../../utils/userAgent";
import { trackerPath } from "../../../utils/trackers";
import { retiredInstalls } from "../../../utils/userscriptParams";
import { ConfirmDialog } from "../../common/ConfirmDialog";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { buttonClass } from "../../ui/buttonStyles";
import { PlusIcon } from "../../ui/icons";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../../ui/SectionCard";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { ApiKeyRow } from "./ApiKeyRow";
import { CreateKeyPanel } from "./CreateKeyPanel";

const PANEL_TRANSITION = { duration: 0.3, ease: [0.16, 1, 0.3, 1] } as const;

const GROUP_HEADING = "text-2xs font-bold uppercase tracking-wider text-fg-subtle";

export function ApiKeysCard() {
    const keysQuery = useQuery(queries.auth.keys());
    // Only for names and icons; without it, groups fall back to the slug.
    const { data: trackers } = useQuery(queries.trackers.list());
    // Loaded up front so the create panel opens at its full height in one go,
    // rather than opening on a placeholder and then jumping.
    useQuery(queries.auth.keyScopes());
    const { success, error } = useNotification();
    const [creating, setCreating] = useState(false);
    // A minute is plenty: flags are counted in days.
    const now = useNow(60_000);
    // Which key each script installed in this browser uses, so "This browser"
    // is exact and the keys it replaced can be flagged.
    const { keyPrefixes: installedPrefixes } = useInstalledScripts();
    // The flagged keys the confirm dialog is about, with why, fixed when it
    // opens so the list can't shift under the user while they decide.
    const [clearing, setClearing] = useState<{ key: ApiKey; reason: string }[] | null>(null);
    const [clearBusy, setClearBusy] = useState(false);

    const trackerBySlug = useMemo(() => new Map<string, Tracker>((trackers ?? []).map((t) => [t.slug, t])), [trackers]);
    const groups = useMemo(() => groupApiKeys(keysQuery.data ?? []), [keysQuery.data]);
    const statuses = useMemo(
        () => classifyApiKeys(keysQuery.data ?? [], installedPrefixes, navigator.userAgent, now),
        [keysQuery.data, installedPrefixes, now],
    );
    // Scripts in this browser whose key is gone, so everything they send is
    // rejected. Only once the keys and scripts have loaded, or every script
    // would match. Scripts the server no longer has can't be reinstalled, so
    // they're left out.
    const { scripts, isLoaded: areScriptsLoaded } = useUserscripts();
    const revokedNames = useMemo(() => {
        if (!keysQuery.isSuccess || !areScriptsLoaded) return [];
        const retired = new Set(retiredInstalls(scripts, Object.keys(installedPrefixes)));
        return revokedInstalls(keysQuery.data, installedPrefixes)
            .filter((slug) => !retired.has(slug))
            .map((slug) => trackerBySlug.get(slug)?.name ?? slug);
    }, [keysQuery.isSuccess, keysQuery.data, areScriptsLoaded, scripts, installedPrefixes, trackerBySlug]);
    const flaggedKeys = useMemo(() => (keysQuery.data ?? []).filter((k) => statuses.get(k.id)?.flag), [keysQuery.data, statuses]);
    const statusOf = (key: ApiKey): KeyStatus => statuses.get(key.id) ?? { flag: null, thisBrowser: false };
    const openClearDialog = () =>
        setClearing(
            flaggedKeys.flatMap((key) => {
                const flag = statuses.get(key.id)?.flag;
                return flag ? [{ key, reason: keyFlagLabel(flag, key, now) }] : [];
            }),
        );

    const handleRevoke = async (key: ApiKey) => {
        const label = key.tracker_slug ? `the ${describeUserAgent(key.device)} key` : `"${key.name}"`;
        try {
            await revokeApiKey(key.id);
            success(`Revoked ${label}.`);
            await apiKeysChanged();
        } catch (err) {
            if (isNotFoundError(err)) {
                // Already gone, e.g. revoked in another tab: just catch up.
                success("That key was already revoked.");
                await apiKeysChanged();
                return;
            }
            error(`Couldn't revoke ${label}: ${getApiErrorMessage(err)}`);
        }
    };

    // There's no bulk endpoint: one DELETE per key, and some may fail while
    // the rest go through. A 404 means it's already gone, which is the goal.
    const handleClearFlagged = async () => {
        if (!clearing) return;
        setClearBusy(true);
        const results = await Promise.allSettled(clearing.map(({ key }) => revokeApiKey(key.id)));
        const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected" && !isNotFoundError(r.reason));
        const revoked = results.length - failures.length;
        if (failures.length === 0) {
            success(`Revoked ${revoked} unused ${revoked === 1 ? "key" : "keys"}.`);
        } else {
            error(`Revoked ${revoked} of ${results.length} unused keys. ${failures.length} failed: ${getApiErrorMessage(failures[0].reason)}`);
        }
        setClearBusy(false);
        setClearing(null);
        await apiKeysChanged();
    };

    const keys = keysQuery.data ?? [];

    return (
        <SectionCard
            title="API keys"
            badge={keysQuery.isSuccess && <CountBadge count={keys.length} noun="key" />}
            subtitle="Let userscripts and other tools use the API without signing in."
            actions={
                !creating && (
                    <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setCreating(true)}>
                        Create key
                    </Button>
                )
            }
        >
            <div>
                {/* Slides open and closed; the gap below it is inside, so it
                    shrinks with the panel instead of jumping at the end. */}
                <AnimatePresence initial={false}>
                    {creating && (
                        <motion.div
                            key="create"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={PANEL_TRANSITION}
                            className="overflow-hidden"
                        >
                            <div className="pb-4">
                                <CreateKeyPanel onDone={() => setCreating(false)} />
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Outside the key lists, so it still shows when every key is gone. */}
                {revokedNames.length > 0 && (
                    <Alert
                        tone="warning"
                        className="mb-4"
                        action={
                            <Link to="/settings?tab=userscripts" className={buttonClass("secondary", "sm")}>
                                Userscripts
                            </Link>
                        }
                    >
                        The {new Intl.ListFormat("en", { type: "conjunction" }).format(revokedNames)}{" "}
                        {revokedNames.length === 1 ? "script in this browser uses a revoked key, so its" : "scripts in this browser use revoked keys, so their"}{" "}
                        stats are rejected. Reinstall {revokedNames.length === 1 ? "it" : "them"} from Userscripts.
                    </Alert>
                )}

                {keysQuery.isPending ? (
                    <SectionSkeleton />
                ) : keysQuery.isError ? (
                    <Alert tone="error">Couldn't load API keys: {getApiErrorMessage(keysQuery.error)}</Alert>
                ) : keys.length === 0 ? (
                    !creating && <SectionEmpty message="No keys yet. Installing a userscript creates one for that browser; create one here for anything else." />
                ) : (
                    <div className="space-y-6">
                        {groups.userscripts.length > 0 && (
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <h3 className={GROUP_HEADING}>Userscripts</h3>
                                        <p className="text-2xs text-fg-muted mt-0.5">
                                            Each install has its own key. Revoking one stops the script on that device until it's reinstalled.
                                        </p>
                                    </div>
                                    {flaggedKeys.length > 0 && (
                                        <Button size="sm" variant="danger" onClick={openClearDialog}>
                                            Clear {flaggedKeys.length} unused {flaggedKeys.length === 1 ? "key" : "keys"}
                                        </Button>
                                    )}
                                </div>
                                {groups.userscripts.map((group) => {
                                    const tracker = trackerBySlug.get(group.slug);
                                    return (
                                        <div key={group.slug}>
                                            <div className="flex items-center gap-2 py-1">
                                                <TrackerAvatar slug={group.slug} label={tracker?.definition?.abbr} name={tracker?.name ?? group.slug} size="2xs" />
                                                {tracker ? (
                                                    <Link to={trackerPath(tracker)} className="text-sm font-semibold text-fg hover:text-accent-fg truncate">
                                                        {tracker.name}
                                                    </Link>
                                                ) : (
                                                    <span className="text-sm font-semibold text-fg truncate">{group.slug}</span>
                                                )}
                                                <span className="text-2xs text-fg-subtle">
                                                    {group.keys.length} {group.keys.length === 1 ? "install" : "installs"}
                                                </span>
                                            </div>
                                            <ul className="-mx-2 divide-y divide-line-subtle">
                                                {group.keys.map((key) => (
                                                    <ApiKeyRow key={key.id} apiKey={key} status={statusOf(key)} now={now} onRevoke={handleRevoke} />
                                                ))}
                                            </ul>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        {groups.other.length > 0 && (
                            <div className="space-y-1">
                                <h3 className={GROUP_HEADING}>{groups.userscripts.length > 0 ? "Other keys" : "Keys"}</h3>
                                <ul className="-mx-2 divide-y divide-line-subtle">
                                    {groups.other.map((key) => (
                                        <ApiKeyRow key={key.id} apiKey={key} status={statusOf(key)} now={now} onRevoke={handleRevoke} />
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <ConfirmDialog
                isOpen={clearing !== null}
                tone="danger"
                title={`Revoke ${clearing?.length ?? 0} userscript ${clearing?.length === 1 ? "key" : "keys"}?`}
                subtitle="These look unused or left behind by a reinstall."
                confirmLabel="Revoke"
                busyLabel="Revoking..."
                busy={clearBusy}
                onConfirm={handleClearFlagged}
                onCancel={() => setClearing(null)}
            >
                <div className="space-y-3 text-xs text-fg-secondary">
                    <p>If a script on one of these devices is still installed, it stops sending data until it's reinstalled.</p>
                    <ul className="max-h-48 overflow-y-auto rounded-xl border border-line-subtle divide-y divide-line-subtle">
                        {clearing?.map(({ key: k, reason }) => (
                            <li key={k.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                                <span className="truncate">
                                    <span className="font-semibold text-fg">{trackerBySlug.get(k.tracker_slug ?? "")?.name ?? k.tracker_slug}</span>
                                    {" · "}
                                    {describeUserAgent(k.device)}
                                </span>
                                <span className="shrink-0 text-2xs text-fg-muted">{reason}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </ConfirmDialog>
        </SectionCard>
    );
}
