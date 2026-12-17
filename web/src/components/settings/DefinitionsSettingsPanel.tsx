import { queries } from "../../api/queries";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useStoredState } from "../../hooks/useStoredState";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { useUrlState } from "../../hooks/useUrlState";
import { DefinitionList, type DefinitionFilter } from "./definitions/DefinitionList";
import { useSearchParams } from "react-router-dom";
import {
    getDefinitionYaml,
    convertDefinitionToJson,
    convertDefinitionToYaml,
    createDefinition,
    updateDefinition,
    uploadDefinitionIcon,
    deleteDefinitionIcon,
} from "../../api/definitions";
import { useUserscripts } from "../../hooks/useUserscripts";
import { UserscriptDrawer } from "../../ui/UserscriptDrawer";
import { useUserscriptInstall } from "../../hooks/useUserscriptInstall";
import { getApiErrorMessage } from "../../api/client";
import type {
    DefinitionDTO,
    FieldExtractor,
    TrackerAction,
    StandardMetricKey,
} from "../../types/tracker";

import {
    type StepFormState,
    type ResponseFieldKey,
    type UserGroupFormState,
    type MilestoneFormState,
    type BonusConversionFormState,
    formStepsToDefs,
    stepDefToFormState,
    userGroupToFormState,
    milestoneToFormState,
    bonusConversionToFormState,
    formStateToUserGroups,
    formStateToMilestones,
    formStateToBonusConversion,
} from "./definitions/definitionTypes";
import {
    customMetricsToForm,
    formToCustomMetrics,
    trackerEventsToForm,
    type CustomMetricDefFormItem,
} from "../../utils/definitions";
import { GeneralInfoSection } from "./definitions/GeneralInfoSection";
import { MetricsSection } from "./definitions/MetricsSection";
import { CustomMetricsSection } from "./definitions/CustomMetricsSection";
import { ScrapingPipelineSection } from "./definitions/ScrapingPipelineSection";
import { YamlActions } from "./definitions/YamlActions";
import { useApiPreview } from "./definitions/useApiPreview";
import { YamlHighlight } from "./definitions/YamlHighlight";
import { UserGroupsSection } from "./definitions/UserGroupsSection";
import { MilestonesSection } from "./definitions/MilestonesSection";
import { BonusConversionSection } from "./definitions/BonusConversionSection";
import { Button, IconButton } from "../ui/Button";
import { PlusIcon, SpinnerIcon } from "../ui/icons";
import { Alert } from "../ui/Alert";
import { Card } from "../ui/Card";
import { SettingsPanelHeader } from "./SettingsPanelHeader";
import { Tabs } from "../common/Tabs";
import { StatusButton } from "../common/StatusButton";
import { Collapse, FadeSwap, Segmented, SlideSwap } from "../common/Transitions";

const FILTER_PARAM = oneOfParam<DefinitionFilter>(["in_use", "all"]);

const REQUIRED_METRICS: StandardMetricKey[] = ["upload", "download"];

// Mirrors the backend's slug rule (domain.ValidSlugRegex).
const SLUG_PATTERN = /^[a-z0-9_-]{1,64}$/;

const STARTER_YAML_TEMPLATE = `# Tracker Squared - Tracker Definition
# slug: unique lowercase id (a-z, 0-9, - and _), used in URLs; can't be changed later
slug: my-tracker
name: My Custom Tracker
# abbr: short display label, doesn't need to be unique
abbr: MT
# bufferRatio: the ratio the site works buffer out against (upload / bufferRatio - download).
# Leave it out to work buffer out at 1.0 (upload - download).
bufferRatio: 1.0
defaultUrls:
  - "https://tracker.example.com"
metrics:
  - upload
  - download
  - bonus_points
# steps: the requests a sync makes, in order. Leave it out for manual entry.
steps:
  - name: stats
    request:
      path: "/api/user"
      headers:
        Authorization: "Bearer {{ .APIKey }}"
    response:
      uploaded:
        path: "response.uploaded"
      downloaded:
        path: "response.downloaded"
      bonusPoints:
        path: "response.bonus_points"
      userGroup:
        path: "response.user_group"
`;

type EditorMode = "ui" | "yaml";
const EDITOR_MODE_KEY = storageKey("definitions", "editor_mode");
const parseEditorMode = (v: unknown): EditorMode | undefined => (v === "ui" || v === "yaml" ? v : undefined);

export function DefinitionsSettingsPanel() {
    const [searchParams, setSearchParams] = useSearchParams();
    const definitionsQuery = useQuery(queries.definitions.list());
    const definitions = useMemo(() => definitionsQuery.data ?? [], [definitionsQuery.data]);
    const loadingList = definitionsQuery.isLoading;
    const listError = definitionsQuery.error ? getApiErrorMessage(definitionsQuery.error, "Failed to load definitions") : null;
    const [searchTerm, setSearchTerm] = useUrlState("q", stringParam, "");
    const [listFilter, setListFilter] = useUrlState("filter", FILTER_PARAM, "in_use");
    // Only marks which definitions are in use; if it fails, nothing is marked.
    const { data: trackers } = useQuery(queries.trackers.list());
    const inUseSlugs = useMemo(() => new Set((trackers ?? []).map((t) => t.slug)), [trackers]);

    // Editor state
    const [selectedDefSlug, setSelectedDefSlug] = useState<string | null>(null);
    const [isCreatingNew, setIsCreatingNew] = useState(false);
    // UI or YAML editing is a preference, remembered in this browser.
    const [editorMode, setEditorMode] = useStoredState(EDITOR_MODE_KEY, "ui", parseEditorMode);

    // Tabs state
    const [activeTab, setActiveTab] = useState<"general" | "scraping" | "metrics" | "groups" | "milestones" | "bonus">("general");

    // YAML Editor state
    const [yamlCode, setYamlCode] = useState("");
    const [loadingYaml, setLoadingYaml] = useState(false);
    // Switching between Form and YAML converts the view being left into the
    // other, through the server, when it has changed since the two last
    // matched. These hold each side as it was then; null when they've never
    // matched, so the next switch always converts.
    const syncedYamlRef = useRef<string | null>(null);
    const syncedFormRef = useRef<string | null>(null);
    // Set when the form has just been filled to match: the next render records
    // the form as it now is.
    const formJustSyncedRef = useRef(false);
    const [switching, setSwitching] = useState(false);
    const [switchError, setSwitchError] = useState<string | null>(null);
    // Shown when the YAML is rebuilt from the form over YAML that had comments.
    const [rebuiltNote, setRebuiltNote] = useState(false);

    // UI Form State: General
    const [formSlug, setFormSlug] = useState("");
    const [formAbbr, setFormAbbr] = useState("");
    const [formBufferRatio, setFormBufferRatio] = useState("");
    const [formName, setFormName] = useState("");
    const [formUrls, setFormUrls] = useState<string[]>([]);
    const [formMetrics, setFormMetrics] = useState<StandardMetricKey[]>(["upload", "download", "bonus_points"]);
    const [actions, setActions] = useState<TrackerAction[] | undefined>(undefined);

    // UI Form State: Custom metrics the definition declares
    const [customMetrics, setCustomMetrics] = useState<CustomMetricDefFormItem[]>([]);

    // UI Form State: Steps
    const [steps, setSteps] = useState<StepFormState[]>([]);
    const [activeStepIndex, setActiveStepIndex] = useState(0);

    // Testing the API steps against a tracker. Kept here rather than in the API
    // tab, so a test lasts across tabs and views until the definition is left.
    const preview = useApiPreview({
        steps,
        activeStepIndex,
        customMetrics,
        definitionSlug: isCreatingNew ? null : selectedDefSlug,
        defaultUrls: formUrls,
    });
    const resetPreview = preview.reset;

    // UI Form State: User Groups & Milestones
    const [userGroups, setUserGroups] = useState<UserGroupFormState[]>([]);
    const [milestones, setMilestones] = useState<MilestoneFormState[]>([]);

    // UI Form State: Bonus Conversion
    const [bonusConversion, setBonusConversion] = useState<BonusConversionFormState>({
        upload: { enabled: false, note: "", limits: { ratio_above: "", upload_above: "", max_buffer: "" }, tiers: [] },
        tokens: { enabled: false, note: "", limits: { ratio_above: "", upload_above: "", max_buffer: "" }, tiers: [] },
    });

    // Submission state
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    // The last save, shown on the Save button as a tick or a cross for a moment.
    // A failure's reason also shows as an alert.
    const [saveResult, setSaveResult] = useState<{ ok: boolean; message?: string } | null>(null);
    useEffect(() => {
        if (!saveResult) return;
        const timer = setTimeout(() => setSaveResult(null), 4000);
        return () => clearTimeout(timer);
    }, [saveResult]);
    // Which way the list and the editor slide: +1 going into a definition, -1
    // coming back to the list.
    const [navDirection, setNavDirection] = useState(1);

    // Icon Management state
    const [iconKey, setIconKey] = useState(() => Date.now());
    const [uploadingIcon, setUploadingIcon] = useState(false);
    const [iconError, setIconError] = useState<string | null>(null);
    const [iconSuccess, setIconSuccess] = useState<string | null>(null);
    const [stagedIconFile, setStagedIconFile] = useState<File | null>(null);
    const [stagedIconPreview, setStagedIconPreview] = useState<string | null>(null);

    // Release each staged preview's object URL when it's replaced, cleared or the panel unmounts.
    useEffect(() => {
        if (!stagedIconPreview) return;
        return () => URL.revokeObjectURL(stagedIconPreview);
    }, [stagedIconPreview]);

    const { hasUserscript } = useUserscripts();
    const userscript = useUserscriptInstall();
    const handleOpenUserscript = (slug: string, name: string) => userscript.install(slug, name);

    // Fills the form from a definition, when opening one or switching from
    // YAML. Steps keep the ids of the steps already in their places, so a test
    // of a step survives the switch.
    const fillForm = useCallback((def: DefinitionDTO) => {
        setFormSlug(def.slug ?? "");
        setFormAbbr(def.abbr ?? "");
        setFormBufferRatio(def.buffer_ratio != null ? String(def.buffer_ratio) : "");
        setFormName(def.name || "");
        const rawUrls = def.default_urls || [];
        setFormUrls(rawUrls.length > 0 ? [...rawUrls] : [""]);
        setActions(def.actions);
        const rawMetrics = def.metrics || [];
        setFormMetrics(Array.from(new Set([...REQUIRED_METRICS, ...rawMetrics])) as StandardMetricKey[]);
        setCustomMetrics(customMetricsToForm(def.custom_metrics));
        // No steps means the definition is entered by hand.
        const nextSteps = (def.steps || []).map(stepDefToFormState);
        setSteps((prev) => nextSteps.map((step, i) => (prev[i] ? { ...step, id: prev[i].id } : step)));
        setActiveStepIndex((idx) => (idx < nextSteps.length ? idx : 0));
        setUserGroups((def.user_groups || []).map(userGroupToFormState));
        setMilestones((def.milestones || []).map(milestoneToFormState));
        setBonusConversion(bonusConversionToFormState(def.bonus_conversion));
    }, []);

    const openEditDefinition = useCallback(async (def: DefinitionDTO) => {
        setNavDirection(1);
        setIsCreatingNew(false);
        setSelectedDefSlug(def.slug);
        setSaveError(null);
        setSaveResult(null);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setIconKey(Date.now());

        setActiveTab("general");

        resetPreview();
        setSteps([]);
        setActiveStepIndex(0);
        fillForm(def);
        syncedFormRef.current = null;
        formJustSyncedRef.current = true;
        setSwitchError(null);
        setRebuiltNote(false);

        // Load YAML in parallel
        setLoadingYaml(true);
        try {
            const yamlStr = await getDefinitionYaml(def.slug);
            setYamlCode(yamlStr);
            // The saved YAML and the saved definition match.
            syncedYamlRef.current = yamlStr;
        } catch {
            // The form is right; the YAML view is rebuilt from it on the next switch.
            const failed = `# Failed to load YAML for ${def.slug}`;
            setYamlCode(failed);
            syncedYamlRef.current = failed;
            syncedFormRef.current = null;
            formJustSyncedRef.current = false;
        } finally {
            setLoadingYaml(false);
        }
    }, [fillForm, resetPreview]);

    // Deep link: ?def=<slug> opens that definition once the list is in. Each
    // link opens once, so a background reload doesn't reset an open form.
    const defParam = searchParams.get("def")?.toLowerCase() ?? null;
    const openedDefParamRef = useRef<string | null>(null);
    useEffect(() => {
        if (!defParam) {
            openedDefParamRef.current = null;
            return;
        }
        if (!definitionsQuery.data || openedDefParamRef.current === defParam) return;
        openedDefParamRef.current = defParam;
        const found = definitionsQuery.data.find((d) => d.slug === defParam);
        // Filling the form from loaded data is the point here, and it happens
        // once per link, so the extra render is expected.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (found) openEditDefinition(found);
    }, [defParam, definitionsQuery.data, openEditDefinition]);

    const openCreateNew = () => {
        setNavDirection(1);
        resetPreview();
        setIsCreatingNew(true);
        setSelectedDefSlug(null);
        setSaveError(null);
        setSaveResult(null);

        setActiveTab("general");

        setFormSlug("");
        setFormAbbr("");
        setFormBufferRatio("");
        setFormName("");
        setFormUrls(["https://tracker.example.com"]);
        setFormMetrics(["upload", "download", "bonus_points"]);
        setCustomMetrics([]);
        setActions(undefined);

        setSteps([
            {
                id: `step-${Date.now()}`,
                name: "stats",
                reqPath: "/api/user",
                reqMethod: "GET",
                reqHeaders: [{ key: "Authorization", value: "Bearer {{ .APIKey }}" }],
                reqQueryParams: [],
                reqBody: "",
                exports: [],
                response: {
                    uploaded: { path: "response.uploaded" },
                    downloaded: { path: "response.downloaded" },
                    bonus_points: { path: "response.bonus_points" },
                    user_group: { path: "response.user_group" },
                    seeding: { path: "response.seeding" },
                    seedsize: { path: "response.seedsize" },
                    uploads: { path: "" },
                    snatched: { path: "" },
                    tokens: { path: "" },
                    connectable: { path: "" },
                    required_ratio: { path: "" },
                    average_seedtime: { path: "" },
                    join_date: { path: "" },
                    custom: [],
                    tracker_events: trackerEventsToForm(undefined),
                },
            },
        ]);
        setActiveStepIndex(0);
        setUserGroups([]);
        setMilestones([]);
        setBonusConversion({
            upload: { enabled: false, note: "", limits: { ratio_above: "", upload_above: "", max_buffer: "" }, tiers: [] },
            tokens: { enabled: false, note: "", limits: { ratio_above: "", upload_above: "", max_buffer: "" }, tiers: [] },
        });

        // The starter form and the starter YAML differ, so the first switch converts.
        setYamlCode(STARTER_YAML_TEMPLATE);
        syncedYamlRef.current = null;
        syncedFormRef.current = null;
        setSwitchError(null);
        setRebuiltNote(false);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setIconKey(Date.now());
    };

    const handleBackToList = () => {
        setNavDirection(-1);
        resetPreview();
        setSelectedDefSlug(null);
        setIsCreatingNew(false);
        setSaveError(null);
        setSaveResult(null);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setFormMetrics(["upload", "download", "bonus_points"]);
        setActiveTab("general");
        const newParams = new URLSearchParams(searchParams);
        newParams.delete("def");
        setSearchParams(newParams, { preventScrollReset: true });
    };

    const handleIconFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIconError(null);
        setIconSuccess(null);

        if (file.size > 5 * 1024 * 1024) {
            setIconError("File size exceeds 5MB limit");
            e.target.value = "";
            return;
        }

        if (isCreatingNew) {
            setStagedIconFile(file);
            setStagedIconPreview(URL.createObjectURL(file));
            e.target.value = "";
            return;
        }

        if (selectedDefSlug) {
            setUploadingIcon(true);
            try {
                await uploadDefinitionIcon(selectedDefSlug, file);
                setIconKey(Date.now());
                setStagedIconFile(null);
                setStagedIconPreview(null);
                setIconSuccess("Tracker icon updated successfully!");
                setTimeout(() => setIconSuccess(null), 4000);
            } catch (err: unknown) {
                const msg = getApiErrorMessage(err, "Failed to upload icon");
                setIconError(msg);
            } finally {
                setUploadingIcon(false);
                e.target.value = "";
            }
        }
    };

    const handleDeleteIcon = async () => {
        if (isCreatingNew) {
            setStagedIconFile(null);
            setStagedIconPreview(null);
            return;
        }

        if (!selectedDefSlug) return;

        setUploadingIcon(true);
        setIconError(null);
        setIconSuccess(null);
        try {
            await deleteDefinitionIcon(selectedDefSlug);
            setIconKey(Date.now());
            setStagedIconFile(null);
            setStagedIconPreview(null);
            setIconSuccess("Custom icon removed (reverted to default)");
            setTimeout(() => setIconSuccess(null), 4000);
        } catch (err: unknown) {
            const msg = getApiErrorMessage(err, "Failed to delete icon");
            setIconError(msg);
        } finally {
            setUploadingIcon(false);
        }
    };

    // The form's state as one string, for telling whether it changed since it
    // last matched the YAML.
    const formSnapshot = JSON.stringify({
        formSlug, formAbbr, formBufferRatio, formName, formUrls, formMetrics, actions,
        customMetrics, steps, userGroups, milestones, bonusConversion,
    });
    useEffect(() => {
        if (!formJustSyncedRef.current) return;
        formJustSyncedRef.current = false;
        syncedFormRef.current = formSnapshot;
    }, [formSnapshot]);

    // Moves to the other view, converting the one being left when it has
    // changed since the two last matched. Stays put, saying why, when it can't
    // be converted.
    const switchMode = async (mode: EditorMode) => {
        if (mode === editorMode || switching) return;
        setSwitchError(null);
        setSwitching(true);
        try {
            if (mode === "yaml" && formSnapshot !== syncedFormRef.current) {
                const yaml = await convertDefinitionToYaml(formDefinition(false));
                // The starter's comments are only hints, so losing those needs no note.
                setRebuiltNote(yamlCode !== STARTER_YAML_TEMPLATE && /^\s*#/m.test(yamlCode));
                setYamlCode(yaml);
                syncedYamlRef.current = yaml;
                syncedFormRef.current = formSnapshot;
            } else if (mode === "ui" && yamlCode !== syncedYamlRef.current) {
                const def = await convertDefinitionToJson(yamlCode);
                fillForm(def);
                formJustSyncedRef.current = true;
                syncedYamlRef.current = yamlCode;
                setRebuiltNote(false);
            }
            setEditorMode(mode);
        } catch (err) {
            const from = editorMode === "yaml" ? "The YAML" : "The form";
            setSwitchError(`${from} can't be turned into ${mode === "yaml" ? "YAML" : "the form"} yet: ${getApiErrorMessage(err, "it couldn't be converted")}`);
        } finally {
            setSwitching(false);
        }
    };

    // Step Operations
    const currentStep = steps[activeStepIndex] || steps[0];

    const updateCurrentStep = (patch: Partial<StepFormState>) => {
        setSteps((prev) => {
            const next = [...prev];
            if (next[activeStepIndex]) {
                next[activeStepIndex] = { ...next[activeStepIndex], ...patch };
            }
            return next;
        });
    };

    const updateStepResponseField = (
        fieldKey: ResponseFieldKey,
        patch: Partial<FieldExtractor>
    ) => {
        if (!currentStep) return;
        updateCurrentStep({
            response: {
                ...currentStep.response,
                [fieldKey]: {
                    ...currentStep.response[fieldKey],
                    ...patch,
                },
            },
        });
    };

    const handleAddStep = () => {
        const nextIndex = steps.length;
        const newStep: StepFormState = {
            id: `step-${Date.now()}-${nextIndex}`,
            name: `step_${nextIndex + 1}`,
            reqPath: "/api/user",
            reqMethod: "GET",
            reqHeaders: [{ key: "Authorization", value: "Bearer {{ .APIKey }}" }],
            reqQueryParams: [],
            reqBody: "",
            exports: [],
            response: {
                uploaded: { path: "" },
                downloaded: { path: "" },
                bonus_points: { path: "" },
                user_group: { path: "" },
                seeding: { path: "" },
                seedsize: { path: "" },
                uploads: { path: "" },
                snatched: { path: "" },
                tokens: { path: "" },
                connectable: { path: "" },
                required_ratio: { path: "" },
                average_seedtime: { path: "" },
                join_date: { path: "" },
                custom: [],
                tracker_events: trackerEventsToForm(undefined),
            },
        };
        setSteps([...steps, newStep]);
        setActiveStepIndex(nextIndex);
    };

    const handleDeleteStep = (indexToDelete: number) => {
        const nextSteps = steps.filter((_, i) => i !== indexToDelete);
        setSteps(nextSteps);
        setActiveStepIndex(Math.max(0, Math.min(activeStepIndex, nextSteps.length - 1)));
    };

    // Save handler
    // The form as a definition, for saving or for showing as YAML. Saving
    // needs a slug and a name; a draft being converted doesn't. Throws, saying
    // what to fix, when a part of the form can't be written as a definition.
    const formDefinition = (forSave: boolean): DefinitionDTO => {
        const cleanSlug = formSlug.trim();
        if (forSave) {
            if (!cleanSlug) throw new Error("Slug is required");
            if (!SLUG_PATTERN.test(cleanSlug)) {
                throw new Error("Slug can only use lowercase letters, numbers, - and _ (up to 64 characters)");
            }
            if (!formName.trim()) throw new Error("Tracker Name is required");
        }

        // Empty means not set; anything else has to be a ratio buffer can be worked out against.
        const bufferRatioText = formBufferRatio.trim();
        const bufferRatio = bufferRatioText === "" ? undefined : Number(bufferRatioText);
        if (bufferRatio !== undefined && !(Number.isFinite(bufferRatio) && bufferRatio > 0)) {
            throw new Error("Buffer ratio must be a number above 0, or left empty for 1.0");
        }

        const customMetricsMap = formToCustomMetrics(customMetrics);
        const convertedSteps = formStepsToDefs(steps, customMetricsMap);

        return {
            slug: cleanSlug,
            name: formName.trim(),
            abbr: formAbbr.trim() || undefined,
            buffer_ratio: bufferRatio,
            default_urls: formUrls.map((u) => u.trim()).filter((u) => u.length > 0),
            metrics: Array.from(new Set([...REQUIRED_METRICS, ...formMetrics])) as StandardMetricKey[],
            custom_metrics: customMetricsMap,
            bonus_conversion: formStateToBonusConversion(bonusConversion),
            user_groups: formStateToUserGroups(userGroups),
            milestones: formStateToMilestones(milestones),
            steps: convertedSteps.length > 0 ? convertedSteps : undefined,
            actions: actions,
        };
    };

    const handleSave = async () => {
        setSaving(true);
        setSaveError(null);
        setSaveResult(null);

        try {
            if (editorMode === "yaml") {
                if (!yamlCode.trim()) {
                    throw new Error("YAML definition cannot be empty");
                }
                if (isCreatingNew) {
                    await createDefinition(yamlCode, true);
                    setSaveResult({ ok: true, message: "Created" });
                } else if (selectedDefSlug) {
                    await updateDefinition(selectedDefSlug, yamlCode, true);
                    setSaveResult({ ok: true, message: "Saved" });
                }
            } else {
                // UI Mode Save
                const defPayload = formDefinition(true);
                const cleanSlug = defPayload.slug;

                if (isCreatingNew) {
                    await createDefinition(defPayload, false);
                    if (stagedIconFile) {
                        try {
                            await uploadDefinitionIcon(cleanSlug, stagedIconFile);
                        } catch (iconErr) {
                            console.error("Failed to upload staged icon", iconErr);
                        }
                    }
                    setSaveResult({ ok: true, message: "Created" });
                    setSelectedDefSlug(cleanSlug);
                    setIsCreatingNew(false);
                    setStagedIconFile(null);
                    setStagedIconPreview(null);
                    setIconKey(Date.now());
                } else if (selectedDefSlug) {
                    await updateDefinition(selectedDefSlug, defPayload, false);
                    setSaveResult({ ok: true, message: "Saved" });
                }
            }

        } catch (err: unknown) {
            setSaveError(getApiErrorMessage(err, "Failed to save definition"));
            setSaveResult({ ok: false, message: "Couldn't save: see the error above" });
        } finally {
            setSaving(false);
        }
    };

    const isEditorOpen = isCreatingNew || selectedDefSlug !== null;

    // Editor tabs definition
    const editorTabs: Array<{
        id: "general" | "scraping" | "metrics" | "groups" | "milestones" | "bonus";
        label: string;
        icon: React.ReactNode;
        badge?: React.ReactNode;
    }> = [
        {
            id: "general",
            label: "Info",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                </svg>
            ),
        },
        {
            id: "scraping",
            label: "API",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
            ),
            badge: (
                <span
                    className={`text-3xs font-semibold px-2 py-0.5 rounded-full border ${
                        steps.length === 0
                            ? "bg-muted text-fg-muted border-line-strong"
                            : "bg-accent-soft text-accent-strong border-accent-line"
                    }`}
                >
                    {steps.length === 0 ? "0" : steps.length}
                </span>
            ),
        },
        {
            id: "metrics",
            label: "Metrics",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
                </svg>
            ),
            badge: (
                <span className="text-3xs font-semibold px-2 py-0.5 rounded-full bg-muted text-fg-secondary border border-line-strong">
                    {formMetrics.length}
                </span>
            ),
        },
        {
            id: "groups",
            label: "Ranks",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
                </svg>
            ),
            badge: (
                <span
                    className={`text-3xs font-semibold px-2 py-0.5 rounded-full border ${
                        userGroups.length > 0
                            ? "bg-accent-soft text-accent-strong border-accent-line"
                            : "bg-muted text-fg-muted border-line-strong"
                    }`}
                >
                    {userGroups.length}
                </span>
            ),
        },
        {
            id: "milestones",
            label: "Milestones",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0l2.77-.693a9 9 0 016.208.682l.108.054a9 9 0 006.086.71l3.114-.732a48.524 48.524 0 01-.005-10.499l-3.11.732a9 9 0 01-6.085-.711l-.108-.054a9 9 0 00-6.208-.682L3 4.5M3 15V4.5" />
                </svg>
            ),
            badge: (
                <span
                    className={`text-3xs font-semibold px-2 py-0.5 rounded-full border ${
                        milestones.length > 0
                            ? "bg-accent-soft text-accent-strong border-accent-line"
                            : "bg-muted text-fg-muted border-line-strong"
                    }`}
                >
                    {milestones.length}
                </span>
            ),
        },
        {
            id: "bonus",
            label: "Bonus Points",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
            ),
            badge: (
                <span
                    className={`text-3xs font-semibold px-2 py-0.5 rounded-full border ${
                        (bonusConversion.upload.tiers.length + bonusConversion.tokens.tiers.length) > 0
                            ? "bg-accent-soft text-accent-strong border-accent-line"
                            : "bg-muted text-fg-muted border-line-strong"
                    }`}
                >
                    {bonusConversion.upload.tiers.length + bonusConversion.tokens.tiers.length}
                </span>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            <SettingsPanelHeader
                title="Tracker definitions"
                subtitle="How each tracker's stats are read."
                actions={
                    !isEditorOpen && (
                        <Button variant="primary" icon={<PlusIcon />} onClick={openCreateNew}>
                            Create definition
                        </Button>
                    )
                }
            />

            {/* The list and the editor slide between each other */}
            <SlideSwap swapKey={isEditorOpen ? "editor" : "list"} direction={navDirection}>
            {/* EDITOR VIEW */}
            {isEditorOpen ? (
                <Card className="overflow-hidden space-y-6 p-6">
                    {/* Editor Navigation Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line-subtle">
                        <div className="flex items-center gap-3">
                            <IconButton
                                size="sm"
                                onClick={handleBackToList}
                                aria-label="Back to list"
                                icon={
                                    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-hidden>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                                    </svg>
                                }
                            />
                            <div className="flex items-center gap-2">
                                <h3 className="text-base font-bold text-fg">
                                    {isCreatingNew ? "New Tracker Definition" : `Edit Definition: ${formName || selectedDefSlug}`}
                                </h3>
                                {selectedDefSlug && (
                                    <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-accent-soft text-accent-strong border border-accent-line">
                                        {selectedDefSlug}
                                    </span>
                                )}
                                {/* Install makes a key tied to the tracker, so it needs one. */}
                                {selectedDefSlug && hasUserscript(selectedDefSlug) && !inUseSlugs.has(selectedDefSlug) && (
                                    <span
                                        title="Add this tracker first to install its script"
                                        className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold text-fg-muted bg-muted border border-line"
                                    >
                                        Userscript Available
                                    </span>
                                )}
                                {selectedDefSlug && hasUserscript(selectedDefSlug) && inUseSlugs.has(selectedDefSlug) && (
                                    <button
                                        type="button"
                                        onClick={() => handleOpenUserscript(selectedDefSlug, formName || selectedDefSlug)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-success-strong bg-success-soft border border-success-line hover:bg-success-line transition-colors cursor-pointer shadow-2xs"
                                    >
                                        <span>Userscript Available</span>
                                        <span className="text-2xs">↗</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* View Switcher Pill: Form vs YAML */}
                        <Segmented
                            value={editorMode}
                            options={[
                                ["ui", "Form"],
                                ["yaml", "YAML"],
                            ]}
                            onChange={switchMode}
                            disabled={switching || loadingYaml}
                            aria-label="Edit as"
                        />
                    </div>

                    {/* Alerts */}
                    {/* Each opens and closes smoothly. The card's spacing would leave a gap
                        while closed, so they share one wrapper with spacing inside. */}
                    <div className="-mt-6">
                        <Collapse show={switchError !== null} pad="pt-6">
                            <Alert tone="error" onDismiss={() => setSwitchError(null)}>
                                {switchError}
                            </Alert>
                        </Collapse>
                        <Collapse show={editorMode === "yaml" && rebuiltNote} pad="pt-6">
                            <Alert tone="info" onDismiss={() => setRebuiltNote(false)}>
                                Rebuilt from the form: comments and formatting from the YAML before aren't kept.
                            </Alert>
                        </Collapse>
                        <Collapse show={saveError !== null} pad="pt-6">
                            <Alert tone="error" onDismiss={() => setSaveError(null)}>
                                {saveError}
                            </Alert>
                        </Collapse>
                    </div>

                    <FadeSwap swapKey={editorMode}>
                    {/* PLAIN YAML EDITOR */}
                    {editorMode === "yaml" ? (
                        <div className="space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-well border border-line rounded-xl text-xs text-fg-muted">
                                <div className="flex items-center gap-2">
                                    <span className="font-semibold text-fg">YAML Definition</span>
                                    <span className="text-fg-subtle">•</span>
                                    <span>
                                        Supports Go templates (e.g.{" "}
                                        <code className="bg-raised border border-line-strong px-1 py-0.5 rounded font-mono text-2xs text-accent-strong">
                                            &#123;&#123; .APIKey &#125;&#125;
                                        </code>
                                        ,{" "}
                                        <code className="bg-raised border border-line-strong px-1 py-0.5 rounded font-mono text-2xs text-accent-strong">
                                            &#123;&#123; .Vars.variable &#125;&#125;
                                        </code>
                                        )
                                    </span>
                                </div>
                                <div className="self-start sm:self-auto">
                                    <YamlActions yaml={yamlCode} slug={isCreatingNew ? null : selectedDefSlug} />
                                </div>
                            </div>

                            {loadingYaml ? (
                                <div className="p-16 text-center text-xs text-fg-subtle bg-well border border-line rounded-xl flex items-center justify-center gap-2">
                                    <SpinnerIcon className="w-4 h-4 text-accent-fg" />
                                    Loading YAML source...
                                </div>
                            ) : (
                                // A coloured copy of the text sits under the editor in the same grid
                                // cell, with the editor's own text transparent so only its cursor and
                                // selection show. The copy also sets the height, so the box grows to
                                // fit the whole definition without measuring, and the page doesn't
                                // jump while typing. 22 rows is the least it shows.
                                <div className="grid rounded-xl overflow-hidden border border-line-strong bg-well shadow-xs focus-within:ring-2 focus-within:ring-focus focus-within:bg-surface">
                                    <div
                                        aria-hidden
                                        className="[grid-area:1/1] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words pointer-events-none"
                                    >
                                        <YamlHighlight text={yamlCode} />
                                    </div>
                                    <textarea
                                        rows={22}
                                        value={yamlCode}
                                        onChange={(e) => setYamlCode(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Tab") {
                                                e.preventDefault();
                                                // Kept, since React clears currentTarget once the handler returns.
                                                const el = e.currentTarget;
                                                const start = el.selectionStart;
                                                const end = el.selectionEnd;
                                                const val = el.value;
                                                setYamlCode(val.substring(0, start) + "  " + val.substring(end));
                                                setTimeout(() => {
                                                    el.selectionStart = el.selectionEnd = start + 2;
                                                }, 0);
                                            }
                                        }}
                                        spellCheck={false}
                                        className="[grid-area:1/1] block w-full p-4 font-mono text-xs leading-relaxed text-transparent caret-fg bg-transparent resize-none overflow-hidden focus:outline-none placeholder:text-fg-subtle"
                                        placeholder="# Paste or type YAML definition here..."
                                    />
                                </div>
                            )}
                        </div>
                    ) : (
                        /* UI FORM TABS VIEW */
                        <div className="space-y-6">
                            {/* Horizontal Tabs Navigation Bar */}
                            <Tabs
                                tabs={editorTabs}
                                value={activeTab}
                                onChange={setActiveTab}
                                aria-label="Editor tabs"
                                className="-mx-6 px-6"
                            />

                            {/* Active Tab Content Panel: fades between tabs */}
                            <FadeSwap swapKey={activeTab}>
                                {activeTab === "general" && (
                                    <GeneralInfoSection
                                        formSlug={formSlug}
                                        setFormSlug={setFormSlug}
                                        formAbbr={formAbbr}
                                        setFormAbbr={setFormAbbr}
                                        isCreatingNew={isCreatingNew}
                                        formName={formName}
                                        setFormName={setFormName}
                                        formUrls={formUrls}
                                        setFormUrls={setFormUrls}
                                        selectedDefSlug={selectedDefSlug}
                                        iconKey={iconKey}
                                        uploadingIcon={uploadingIcon}
                                        iconError={iconError}
                                        iconSuccess={iconSuccess}
                                        stagedIconPreview={stagedIconPreview}
                                        stagedIconFile={stagedIconFile}
                                        handleIconFileChange={handleIconFileChange}
                                        handleDeleteIcon={handleDeleteIcon}
                                    />
                                )}

                                {activeTab === "scraping" && (
                                    <ScrapingPipelineSection
                                        // A fresh section per definition, so a test of one isn't shown against another.
                                        key={isCreatingNew ? "new" : (selectedDefSlug ?? "none")}
                                        steps={steps}
                                        setSteps={setSteps}
                                        activeStepIndex={activeStepIndex}
                                        setActiveStepIndex={setActiveStepIndex}
                                        handleAddStep={handleAddStep}
                                        handleDeleteStep={handleDeleteStep}
                                        updateCurrentStep={updateCurrentStep}
                                        updateStepResponseField={updateStepResponseField}
                                        customMetrics={customMetrics}
                                        setCustomMetrics={setCustomMetrics}
                                        preview={preview}
                                    />
                                )}

                                {activeTab === "metrics" && (
                                    <div className="space-y-6">
                                        <MetricsSection
                                            formMetrics={formMetrics}
                                            setFormMetrics={setFormMetrics}
                                            formBufferRatio={formBufferRatio}
                                            setFormBufferRatio={setFormBufferRatio}
                                            steps={steps}
                                        />
                                        <CustomMetricsSection metrics={customMetrics} setMetrics={setCustomMetrics} />
                                    </div>
                                )}

                                {activeTab === "groups" && (
                                    <UserGroupsSection
                                        groups={userGroups}
                                        setGroups={setUserGroups}
                                    />
                                )}

                                {activeTab === "milestones" && (
                                    <MilestonesSection
                                        milestones={milestones}
                                        setMilestones={setMilestones}
                                    />
                                )}

                                {activeTab === "bonus" && (
                                    <BonusConversionSection
                                        bonusConversion={bonusConversion}
                                        setBonusConversion={setBonusConversion}
                                    />
                                )}
                            </FadeSwap>
                        </div>
                    )}
                    </FadeSwap>

                    {/* Bottom Save / Actions Bar */}
                    <div className="pt-4 border-t border-line-subtle flex items-center justify-between">
                        <Button
                            onClick={handleBackToList}
                        >
                            Cancel
                        </Button>
                        <StatusButton
                            label={isCreatingNew ? "Create Definition" : "Save Changes"}
                            variant="primary"
                            busy={saving}
                            onClick={handleSave}
                            disabled={saving}
                            result={saveResult}
                        />
                    </div>
                </Card>
            ) : (
                <div className="space-y-4">
                    {listError && <Alert tone="error">Couldn't load definitions: {listError}</Alert>}
                    <DefinitionList
                        definitions={definitions}
                        isLoading={loadingList}
                        inUse={inUseSlugs}
                        hasUserscript={hasUserscript}
                        filter={listFilter}
                        onFilterChange={setListFilter}
                        search={searchTerm}
                        onSearchChange={setSearchTerm}
                        iconKey={iconKey}
                        onOpen={openEditDefinition}
                    />
                </div>
            )}
            </SlideSwap>

            <UserscriptDrawer {...userscript.drawerProps} />
        </div>
    );
}
