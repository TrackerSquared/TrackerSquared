import { queries } from "../../api/queries";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useUserscripts } from "../../hooks/useUserscripts";
import type { UserscriptUrlParams } from "../../api/userscripts";
import { useUserscriptInstall } from "../../hooks/useUserscriptInstall";
import { useInstalledScripts } from "../../hooks/useInstalledScripts";
import { useQuery } from "@tanstack/react-query";
import type { Tracker } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { UserscriptDrawer } from "../../ui/UserscriptDrawer";
import { useSettings } from "../../context/SettingsContext";
import { DEFAULT_USER_SETTINGS } from "../../types/settings";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { useUrlState } from "../../hooks/useUrlState";
import {
    effectiveUserscriptParams,
    loadUserscriptOverrides,
    retiredInstalls,
    saveUserscriptOverrides,
    userscriptKey,
    type UserscriptValues,
} from "../../utils/userscriptParams";
import { USERSCRIPT_FIELDS } from "./userscripts/userscriptFields";
import { NumberSettingInput } from "./userscripts/NumberSettingInput";
import { trackerPath } from "../../utils/trackers";
import { revokedInstalls } from "../../utils/apiKeys";
import { Button, IconButton } from "../ui/Button";
import { CheckIcon, CogIcon } from "../ui/icons";
import { Card } from "../ui/Card";
import { inputClass } from "../ui/formStyles";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../ui/chipStyles";
import { SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { StatusChip } from "../ui/StatusChip";
import { RangePills, type RangePillOption } from "../common/RangePills";
import { Collapse, DisclosureToggle } from "../common/Disclosure";
import { SearchBox } from "../pathways/FilterControls";
import { SettingRow, SettingRows } from "./SettingRow";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

const USERSCRIPT_INFO_BANNER_KEY = storageKey("userscripts", "hide_banner");

type FilterMode = "configured" | "needs_attention" | "all";
const FILTER_PARAM = oneOfParam<FilterMode>(["configured", "needs_attention", "all"]);

export function UserscriptsSettingsPanel() {
    const { scripts, isLoading: isScriptsLoading, isLoaded: areScriptsLoaded } = useUserscripts();
    const { settings, updateSetting } = useSettings();

    const { data: trackersData, isLoading: isTrackersLoading } = useQuery(queries.trackers.list());

    const { scripts: installedScripts, keyPrefixes, forgetSettings } = useInstalledScripts();
    const keysQuery = useQuery(queries.auth.keys());
    // Scripts in this browser whose key was revoked. Only once the keys have
    // loaded, so nothing is flagged while they load or if the request fails.
    const revokedSlugs = useMemo(
        () => new Set(keysQuery.isSuccess ? revokedInstalls(keysQuery.data, keyPrefixes) : []),
        [keysQuery.isSuccess, keysQuery.data, keyPrefixes],
    );
    const [expandedTracker, setExpandedTracker] = useState<string | null>(null);
    const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
    const [editingDefaults, setEditingDefaults] = useState(false);

    // Per-tracker overrides persisted in localStorage
    const [trackerOverrides, setTrackerOverrides] = useState<Record<string, UserscriptValues>>(loadUserscriptOverrides);

    const updateTrackerOverride = (slug: string, key: keyof UserscriptValues, value: number | undefined) => {
        const scriptKey = userscriptKey(slug);
        setTrackerOverrides((prev) => {
            const current = { ...(prev[scriptKey] || {}) };
            if (value === undefined) {
                delete current[key];
            } else {
                current[key] = value;
            }
            const next = { ...prev };
            if (Object.keys(current).length === 0) {
                delete next[scriptKey];
            } else {
                next[scriptKey] = current;
            }
            saveUserscriptOverrides(next);
            return next;
        });
    };

    const resetTrackerOverride = (slug: string) => {
        const key = userscriptKey(slug);

        // 1. Remove explicit overrides from state & localStorage
        setTrackerOverrides((prev) => {
            const next = { ...prev };
            delete next[key];
            saveUserscriptOverrides(next);
            return next;
        });

        // 2. Forget the installed script's reported values, so a reinstall uses the defaults
        forgetSettings(slug);
    };

    const [filterMode, setFilterMode] = useUrlState("filter", FILTER_PARAM, "configured");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");

    const [showGuide, setShowGuide] = useState<boolean>(() => {
        try {
            return localStorage.getItem(USERSCRIPT_INFO_BANNER_KEY) !== "true";
        } catch {
            return true;
        }
    });

    const handleToggleGuide = () => {
        setShowGuide((prev) => {
            const next = !prev;
            try {
                if (next) {
                    localStorage.removeItem(USERSCRIPT_INFO_BANNER_KEY);
                } else {
                    localStorage.setItem(USERSCRIPT_INFO_BANNER_KEY, "true");
                }
            } catch {
                // Ignore storage errors
            }
            return next;
        });
    };

    // Configured trackers by slug (a tracker's slug is its definition's, which
    // is also the userscript's).
    const trackerMap = useMemo(() => {
        const map = new Map<string, Tracker>();
        for (const t of trackersData ?? []) map.set(t.slug, t);
        return map;
    }, [trackersData]);

    // Filter scripts according to configured trackers
    const configuredScripts = useMemo(() => {
        return scripts.filter((s) => trackerMap.has(s.slug));
    }, [scripts, trackerMap]);

    // Scripts in this browser the server no longer has.
    const retiredScripts = useMemo(
        () =>
            (areScriptsLoaded ? retiredInstalls(scripts, Object.keys(installedScripts)) : []).map((slug) => ({
                slug,
                name: trackerMap.get(slug)?.name ?? installedScripts[slug].name ?? slug,
                version: installedScripts[slug].version,
            })),
        [areScriptsLoaded, scripts, installedScripts, trackerMap]
    );
    const configuredRetired = retiredScripts.filter((s) => trackerMap.has(s.slug));

    // Configured trackers with userscript that isn't installed, isn't up to date, or uses a revoked key
    const needsAttentionScripts = useMemo(() => {
        return configuredScripts.filter((s) => {
            const installed = installedScripts[s.slug];
            return !installed || installed.version !== s.version || revokedSlugs.has(s.slug);
        });
    }, [configuredScripts, installedScripts, revokedSlugs]);

    // Effective settings for a script: override, then installed value, then default.
    const getEffectiveParams = (slug: string) => {
        const key = userscriptKey(slug);
        return effectiveUserscriptParams(settings, trackerOverrides[key], installedScripts[key]);
    };
    const urlParams = (slug: string): UserscriptUrlParams => {
        const { cooldown, notifs, retries, backoff } = getEffectiveParams(slug);
        return { cooldown, notifs, retries, backoff };
    };
    const userscript = useUserscriptInstall({ paramsFor: urlParams });

    // Apply active filter mode & search query
    const displayedScripts = useMemo(() => {
        let baseList = configuredScripts;
        if (filterMode === "needs_attention") {
            baseList = needsAttentionScripts;
        } else if (filterMode === "all") {
            baseList = scripts;
        }

        if (!searchQuery.trim()) return baseList;
        const q = searchQuery.toLowerCase().trim();
        return baseList.filter(
            (s) => s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q)
        );
    }, [filterMode, configuredScripts, needsAttentionScripts, scripts, searchQuery]);

    const displayedRetired = (filterMode === "configured" ? configuredRetired : retiredScripts).filter((s) => {
        const q = searchQuery.toLowerCase().trim();
        return s.name.toLowerCase().includes(q) || s.slug.includes(q);
    });

    const handleCopyUrl = async (slug: string) => {
        if (!(await userscript.copyUrl(slug))) return;
        setCopiedSlug(slug);
        setTimeout(() => setCopiedSlug(null), 2000);
    };

    const isLoading = isScriptsLoading || isTrackersLoading;

    const filters: RangePillOption<FilterMode>[] = [
        { value: "configured", label: `Your trackers (${configuredScripts.length + configuredRetired.length})`, title: "Userscripts for trackers you've added" },
        { value: "needs_attention", label: `Needs attention (${needsAttentionScripts.length + retiredScripts.length})`, title: "Not installed in this browser, out of date, using a revoked key, or retired" },
        { value: "all", label: `All (${scripts.length + retiredScripts.length})`, title: "Every userscript on the server, and retired ones in this browser" },
    ];

    const defaultsSummary = USERSCRIPT_FIELDS.map((f) => `${settings[f.defaultKey]}${f.suffix} ${f.summary}`).join(" · ");

    return (
        <div className="space-y-6">
            <SettingsPanelHeader
                title="Userscripts"
                subtitle="For trackers without a usable API: a script in your browser sends your stats while you browse the site."
                actions={
                    <DisclosureToggle open={showGuide} onToggle={handleToggleGuide}>
                        How it works
                    </DisclosureToggle>
                }
            />

            <Collapse open={showGuide}>
                <Card className="p-5 text-xs text-fg-secondary">
                    <ol className="space-y-2 list-decimal pl-4 marker:font-semibold marker:text-fg-subtle">
                        <li>
                            Install a userscript manager such as{" "}
                            <a href="https://www.tampermonkey.net/" target="_blank" rel="noreferrer" className="font-semibold text-accent-fg hover:underline">
                                Tampermonkey
                            </a>{" "}
                            or{" "}
                            <a href="https://violentmonkey.github.io/" target="_blank" rel="noreferrer" className="font-semibold text-accent-fg hover:underline">
                                Violentmonkey
                            </a>
                            .
                        </li>
                        <li>Install the script for each tracker below. It sends your stats when you visit the site, at most once per sync gap.</li>
                        <li>The status shows whether this browser has the latest version, and whether its key has been revoked. Other browsers aren't checked.</li>
                        <li>
                            Each install creates a key for that browser, so it can send data without signing in. You can see or revoke keys in{" "}
                            <Link to="/settings?tab=account" className="font-semibold text-accent-fg hover:underline">
                                Settings → Account
                            </Link>
                            .
                        </li>
                    </ol>
                </Card>
            </Collapse>

            {/* The settings new installs get; one line until edited. */}
            <Card className="px-5 py-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs text-fg-muted min-w-0">
                        <span className="font-semibold text-fg">Defaults</span>
                        <span className="mx-2 text-fg-faint">|</span>
                        {defaultsSummary}
                    </p>
                    <DisclosureToggle open={editingDefaults} onToggle={() => setEditingDefaults((v) => !v)}>
                        {editingDefaults ? "Done" : "Edit"}
                    </DisclosureToggle>
                </div>
                <Collapse open={editingDefaults}>
                    <div className="pt-4 mt-3.5 border-t border-line-subtle space-y-4">
                        <SettingRows>
                            {USERSCRIPT_FIELDS.map((field) => (
                                <SettingRow key={field.defaultKey} label={field.label} help={field.help}>
                                    <NumberSettingInput
                                        value={settings[field.defaultKey]}
                                        onCommit={(val) => updateSetting(field.defaultKey, val)}
                                        unit={field.unit}
                                        className={`${inputClass("sm")} w-24`}
                                    />
                                </SettingRow>
                            ))}
                        </SettingRows>
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-2xs text-fg-subtle">Used for new installs. Saved in this browser.</p>
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                    for (const field of USERSCRIPT_FIELDS) {
                                        updateSetting(field.defaultKey, DEFAULT_USER_SETTINGS[field.defaultKey]);
                                    }
                                }}
                            >
                                Reset defaults
                            </Button>
                        </div>
                    </div>
                </Collapse>
            </Card>

            <SectionCard
                title="Scripts"
                actions={<RangePills presets={filters} value={filterMode} onChange={setFilterMode} />}
            >
                <SearchBox value={searchQuery} onChange={setSearchQuery} placeholder="Search userscripts..." />

                {isLoading ? (
                    <SectionSkeleton />
                ) : displayedScripts.length + displayedRetired.length === 0 ? (
                    <SectionEmpty
                        message={
                            searchQuery
                                ? `No userscripts match "${searchQuery}".`
                                : filterMode === "needs_attention"
                                  ? "Every script for your trackers is installed and up to date."
                                  : filterMode === "configured"
                                    ? "None of your trackers have a userscript."
                                    : "There are no userscripts on the server."
                        }
                        action={
                            searchQuery ? (
                                <Button size="sm" onClick={() => setSearchQuery("")}>Clear search</Button>
                            ) : filterMode !== "all" && scripts.length > 0 ? (
                                <Button size="sm" onClick={() => setFilterMode("all")}>Show all</Button>
                            ) : undefined
                        }
                    />
                ) : (
                    <ul className="-mx-2 divide-y divide-line-subtle">
                        {displayedRetired.map((script) => {
                            const tracker = trackerMap.get(script.slug);
                            return (
                                <li key={script.slug} className="flex items-center gap-2.5 px-2 py-2.5">
                                    <TrackerAvatar slug={script.slug} label={tracker?.definition?.abbr} name={script.name} size="xs" />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            {tracker ? (
                                                <Link
                                                    to={trackerPath(tracker)}
                                                    className="text-sm font-semibold text-fg hover:text-accent-fg truncate"
                                                >
                                                    {script.name}
                                                </Link>
                                            ) : (
                                                <span className="text-sm font-semibold text-fg truncate">{script.name}</span>
                                            )}
                                            <span className="text-2xs text-fg-subtle shrink-0">v{script.version}</span>
                                        </div>
                                        <p className="text-xs font-medium text-stale-fg">Uninstall this script from your userscript manager</p>
                                    </div>
                                    <StatusChip tone="warn">Retired</StatusChip>
                                </li>
                            );
                        })}
                        {displayedScripts.map((script) => {
                            const slugKey = script.slug;
                            const installed = installedScripts[slugKey];
                            const tracker = trackerMap.get(slugKey);
                            const isInstalled = !!installed;
                            const isUpToDate = isInstalled && installed.version === script.version;
                            const isRevoked = revokedSlugs.has(slugKey);
                            const isExpanded = expandedTracker === slugKey;
                            const effectiveParams = getEffectiveParams(script.slug);
                            const install = () => userscript.install(script.slug, script.name);
                            // Keys belong to a tracker, so there's nothing to install until it's added.
                            const noTracker = tracker ? undefined : "Add this tracker first";
                            const busy = userscript.busySlug === script.slug;

                            return (
                                <li key={script.slug}>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-2.5">
                                        <div className="flex-1 min-w-48 flex items-center gap-2.5">
                                            <TrackerAvatar slug={script.slug} label={tracker?.definition?.abbr} name={script.name} size="xs" />
                                            <div className="min-w-0 flex items-center gap-2">
                                                {tracker ? (
                                                    <Link
                                                        to={trackerPath(tracker)}
                                                        className="text-sm font-semibold text-fg hover:text-accent-fg truncate"
                                                    >
                                                        {tracker.name}
                                                    </Link>
                                                ) : (
                                                    <span className="text-sm font-semibold text-fg truncate">{script.name}</span>
                                                )}
                                                <span className="text-2xs text-fg-subtle shrink-0">v{script.version}</span>
                                                {effectiveParams.isCustom && (
                                                    <span className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`} title="This tracker uses its own settings">
                                                        Custom
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 ml-auto">
                                            {!tracker ? (
                                                <StatusChip tone="neutral" title="Add this tracker first to install its script">
                                                    No tracker
                                                </StatusChip>
                                            ) : isRevoked ? (
                                                <StatusChip tone="error" title="This browser's script uses a key that's been revoked. Reinstall to get a new one.">
                                                    Key revoked
                                                </StatusChip>
                                            ) : isUpToDate ? (
                                                <StatusChip tone="ok">Installed</StatusChip>
                                            ) : isInstalled ? (
                                                <StatusChip tone="warn" title={`This browser has v${installed.version}`}>
                                                    Update available
                                                </StatusChip>
                                            ) : (
                                                <StatusChip tone="neutral">Not installed</StatusChip>
                                            )}
                                            <IconButton
                                                size="sm"
                                                variant="ghost"
                                                aria-label={`Settings for ${script.name}`}
                                                aria-expanded={isExpanded}
                                                onClick={() => setExpandedTracker(isExpanded ? null : slugKey)}
                                                className={isExpanded ? "text-fg bg-muted" : ""}
                                                icon={<CogIcon />}
                                            />
                                            <Button
                                                size="sm"
                                                variant={isUpToDate && !isRevoked ? "secondary" : "primary"}
                                                onClick={install}
                                                disabled={!tracker}
                                                busy={busy}
                                                title={noTracker}
                                                className="w-24"
                                            >
                                                {isRevoked || isUpToDate ? "Reinstall" : isInstalled ? "Update" : "Install"}
                                            </Button>
                                        </div>
                                    </div>

                                    <Collapse open={isExpanded}>
                                        <div className="mx-2 mb-3 p-4 rounded-xl bg-well border border-line-subtle space-y-4">
                                            <SettingRows>
                                                {USERSCRIPT_FIELDS.map((field) => {
                                                    const browserValue = installed?.[field.overrideKey];
                                                    return (
                                                        <SettingRow
                                                            key={field.overrideKey}
                                                            label={field.label}
                                                            help={
                                                                <>
                                                                    Default {settings[field.defaultKey]}
                                                                    {field.suffix}
                                                                    {browserValue !== undefined && ` · this browser has ${browserValue}${field.suffix}`}
                                                                </>
                                                            }
                                                        >
                                                            <NumberSettingInput
                                                                value={effectiveParams[field.param]}
                                                                onCommit={(val) => updateTrackerOverride(script.slug, field.overrideKey, val)}
                                                                unit={field.unit}
                                                                className={`${inputClass("sm")} w-24`}
                                                            />
                                                        </SettingRow>
                                                    );
                                                })}
                                            </SettingRows>
                                            <div className="flex flex-wrap items-center justify-end gap-2">
                                                <p className="mr-auto text-2xs text-fg-subtle">
                                                    {tracker
                                                        ? "A copied link contains a live key: anyone with it can send data for this tracker."
                                                        : "Add this tracker first to install its script."}
                                                </p>
                                                {effectiveParams.isCustom && (
                                                    <Button size="sm" variant="ghost" onClick={() => resetTrackerOverride(script.slug)}>
                                                        Reset to defaults
                                                    </Button>
                                                )}
                                                <Button
                                                    size="sm"
                                                    onClick={() => handleCopyUrl(script.slug)}
                                                    disabled={!tracker}
                                                    busy={busy}
                                                    icon={copiedSlug === script.slug ? <CheckIcon /> : undefined}
                                                >
                                                    {copiedSlug === script.slug ? "Copied" : "Copy install link"}
                                                </Button>
                                                <Button size="sm" variant="primary" onClick={install} disabled={!tracker} busy={busy}>
                                                    Install with these settings
                                                </Button>
                                            </div>
                                        </div>
                                    </Collapse>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </SectionCard>

            <UserscriptDrawer {...userscript.drawerProps} />
        </div>
    );
}
