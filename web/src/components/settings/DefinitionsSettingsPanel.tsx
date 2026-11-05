import { useState, useEffect, useCallback } from "react";
import { useStoredState } from "../../hooks/useStoredState";
import { storageKey } from "../../utils/viewState";
import { useSearchParams } from "react-router-dom";
import {
    getDefinitions,
    getDefinitionYaml,
    createDefinition,
    updateDefinition,
    uploadDefinitionIcon,
    deleteDefinitionIcon,
} from "../../api/definitions";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { useUserscripts } from "../../hooks/useUserscripts";
import { UserscriptDrawer } from "../../ui/UserscriptDrawer";
import { useUserscriptInstall } from "../../hooks/useUserscriptInstall";
import { getApiErrorMessage } from "../../api/client";
import type {
    DefinitionDTO,
    FieldExtractor,
    ResponseDef,
    StepDef,
    TrackerAction,
    StandardMetricKey,
    MetricKey,
    UserGroup,
    Milestone,
} from "../../types/tracker";
import { METRIC_REGISTRY } from "../../utils/metricRegistry";

import {
    type StepFormState,
    type UserGroupFormState,
    type MilestoneFormState,
    type BonusConversionFormState,
    serializeField,
    stepDefToFormState,
    singleStepToFormState,
    userGroupToFormState,
    milestoneToFormState,
    bonusConversionToFormState,
    formStateToUserGroups,
    formStateToMilestones,
    formStateToBonusConversion,
    formStateToCustomMetrics,
} from "./definitions/definitionTypes";
import { GeneralInfoSection } from "./definitions/GeneralInfoSection";
import { ScrapingPipelineSection } from "./definitions/ScrapingPipelineSection";
import { UserGroupsSection } from "./definitions/UserGroupsSection";
import { MilestonesSection } from "./definitions/MilestonesSection";
import { BonusConversionSection } from "./definitions/BonusConversionSection";

const REQUIRED_METRICS: StandardMetricKey[] = ["upload", "download"];

// Mirrors the backend's slug rule (domain.ValidSlugRegex).
const SLUG_PATTERN = /^[a-z0-9_-]{1,64}$/;

const STARTER_YAML_TEMPLATE = `# Tracker Squared - Tracker Definition
# slug: unique lowercase id (a-z, 0-9, - and _), used in URLs; can't be changed later
slug: my-tracker
name: My Custom Tracker
# abbr: short display label, doesn't need to be unique
abbr: MT
defaultUrls:
  - "https://tracker.example.com"
metrics:
  - upload
  - download
  - bonus_points
# Single request setup (or replace with 'steps:' for multi-step scraping)
request:
  path: "/api/user"
  headers:
    Authorization: "Bearer {{ .APIKey }}"
response:
  uploaded:
    path: "response.uploaded"
    type: "bytes"
  downloaded:
    path: "response.downloaded"
    type: "bytes"
  bonusPoints:
    path: "response.bonus_points"
    type: "float"
  userGroup:
    path: "response.user_group"
    type: "string"
`;

type EditorMode = "ui" | "yaml";
const EDITOR_MODE_KEY = storageKey("definitions", "editor_mode");
const parseEditorMode = (v: unknown): EditorMode | undefined => (v === "ui" || v === "yaml" ? v : undefined);

export function DefinitionsSettingsPanel() {
    const [searchParams, setSearchParams] = useSearchParams();
    const [definitions, setDefinitions] = useState<DefinitionDTO[]>([]);
    const [loadingList, setLoadingList] = useState(true);
    const [listError, setListError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState("");

    // Editor state
    const [selectedDefSlug, setSelectedDefSlug] = useState<string | null>(null);
    const [isCreatingNew, setIsCreatingNew] = useState(false);
    // UI or YAML editing is a preference, remembered in this browser.
    const [editorMode, setEditorMode] = useStoredState(EDITOR_MODE_KEY, "ui", parseEditorMode);

    // Tabs state
    const [activeTab, setActiveTab] = useState<"general" | "scraping" | "groups" | "milestones" | "bonus">("general");

    // YAML Editor state
    const [yamlCode, setYamlCode] = useState("");
    const [loadingYaml, setLoadingYaml] = useState(false);

    // UI Form State: General
    const [formSlug, setFormSlug] = useState("");
    const [formAbbr, setFormAbbr] = useState("");
    const [formName, setFormName] = useState("");
    const [formUrls, setFormUrls] = useState<string[]>([]);
    const [formMetrics, setFormMetrics] = useState<StandardMetricKey[]>(["upload", "download", "bonus_points"]);
    const [actions, setActions] = useState<TrackerAction[] | undefined>(undefined);

    // UI Form State: Steps
    const [steps, setSteps] = useState<StepFormState[]>([]);
    const [activeStepIndex, setActiveStepIndex] = useState(0);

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
    const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

    // Icon Management state
    const [iconKey, setIconKey] = useState(() => Date.now());
    const [uploadingIcon, setUploadingIcon] = useState(false);
    const [iconError, setIconError] = useState<string | null>(null);
    const [iconSuccess, setIconSuccess] = useState<string | null>(null);
    const [stagedIconFile, setStagedIconFile] = useState<File | null>(null);
    const [stagedIconPreview, setStagedIconPreview] = useState<string | null>(null);

    const { hasUserscript } = useUserscripts();
    const userscript = useUserscriptInstall();
    const handleOpenUserscript = (slug: string, name: string) => userscript.install(slug, name);

    const openEditDefinition = useCallback(async (def: DefinitionDTO) => {
        setIsCreatingNew(false);
        setSelectedDefSlug(def.slug);
        setSaveError(null);
        setSaveSuccess(null);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setIconKey(Date.now());

        setActiveTab("general");

        // Populate Top-Level details
        setFormSlug(def.slug);
        setFormAbbr(def.abbr ?? "");
        setFormName(def.name || "");
        const rawUrls = def.default_urls || (def as unknown as Record<string, string[]>).defaultUrls || [];
        setFormUrls(rawUrls.length > 0 ? [...rawUrls] : [""]);
        setActions(def.actions);
        const rawMetrics = def.metrics || [];
        const initialMetrics = Array.from(new Set([...REQUIRED_METRICS, ...rawMetrics])) as StandardMetricKey[];
        setFormMetrics(initialMetrics);

        // Populate Steps (Multi-Step vs Single-Step vs Manual/No-Step)
        if (def.steps && def.steps.length > 0) {
            setSteps(def.steps.map(stepDefToFormState));
        } else if (def.request && (def.request.path || Object.keys(def.request.headers || {}).length > 0)) {
            setSteps([singleStepToFormState(def)]);
        } else {
            setSteps([]);
        }
        setActiveStepIndex(0);

        // Populate User Groups & Milestones
        setUserGroups((def.user_groups || []).map(userGroupToFormState));
        setMilestones((def.milestones || []).map(milestoneToFormState));

        // Populate Bonus Conversions
        setBonusConversion(bonusConversionToFormState(def.bonus_conversion));

        // Load YAML in parallel
        setLoadingYaml(true);
        try {
            const yamlStr = await getDefinitionYaml(def.slug);
            setYamlCode(yamlStr);
        } catch {
            setYamlCode(`# Failed to load YAML for ${def.slug}`);
        } finally {
            setLoadingYaml(false);
        }
    }, []);

    // Initial load of definitions & deep link handler
    useEffect(() => {
        let isMounted = true;
        const defParam = searchParams.get("def");

        getDefinitions()
            .then((defs) => {
                if (isMounted) {
                    setDefinitions(defs);
                    setLoadingList(false);
                    if (defParam) {
                        const found = defs.find((d) => d.slug === defParam.toLowerCase());
                        if (found) {
                            openEditDefinition(found);
                        }
                    }
                }
            })
            .catch((err: unknown) => {
                if (isMounted) {
                    const msg = getApiErrorMessage(err, "Failed to load definitions");
                    setListError(msg);
                    setLoadingList(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [searchParams, openEditDefinition]);

    const refreshDefinitions = async () => {
        try {
            const defs = await getDefinitions();
            setDefinitions(defs);
        } catch (err: unknown) {
            console.error("Failed to refresh definitions", err);
        }
    };

    const openCreateNew = () => {
        setIsCreatingNew(true);
        setSelectedDefSlug(null);
        setSaveError(null);
        setSaveSuccess(null);

        setActiveTab("general");

        setFormSlug("");
        setFormAbbr("");
        setFormName("");
        setFormUrls(["https://tracker.example.com"]);
        setFormMetrics(["upload", "download", "bonus_points"]);
        setActions(undefined);

        setSteps([
            {
                id: `step-${Date.now()}`,
                name: "default",
                reqPath: "/api/user",
                reqMethod: "GET",
                reqHeaders: [{ key: "Authorization", value: "Bearer {{ .APIKey }}" }],
                reqQueryParams: [],
                reqBody: "",
                exports: [],
                response: {
                    uploaded: { path: "response.uploaded", type: "bytes" },
                    downloaded: { path: "response.downloaded", type: "bytes" },
                    bonus_points: { path: "response.bonus_points", type: "float" },
                    user_group: { path: "response.user_group", type: "string" },
                    seeding: { path: "response.seeding", type: "int" },
                    seedsize: { path: "response.seedsize", type: "bytes" },
                    uploads: { path: "", type: "int" },
                    snatched: { path: "", type: "int" },
                    tokens: { path: "", type: "int" },
                    connectable: { path: "", type: "boolean" },
                    required_ratio: { path: "", type: "float" },
                    average_seedtime: { path: "", type: "duration" },
                    join_date: { path: "", type: "string" },
                    custom: [],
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

        setYamlCode(STARTER_YAML_TEMPLATE);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setIconKey(Date.now());
    };

    const handleBackToList = () => {
        setSelectedDefSlug(null);
        setIsCreatingNew(false);
        setSaveError(null);
        setSaveSuccess(null);
        setIconError(null);
        setIconSuccess(null);
        setStagedIconFile(null);
        setStagedIconPreview(null);
        setFormMetrics(["upload", "download", "bonus_points"]);
        setActiveTab("general");
        const newParams = new URLSearchParams(searchParams);
        newParams.delete("def");
        setSearchParams(newParams);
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

    const switchMode = async (mode: "ui" | "yaml") => {
        setEditorMode(mode);
        if (mode === "yaml" && selectedDefSlug && !yamlCode) {
            setLoadingYaml(true);
            try {
                const yamlStr = await getDefinitionYaml(selectedDefSlug);
                setYamlCode(yamlStr);
            } catch (err) {
                console.error("Failed to load YAML", err);
            } finally {
                setLoadingYaml(false);
            }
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
        fieldKey: keyof Omit<StepFormState["response"], "custom">,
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
                uploaded: { path: "", type: "bytes" },
                downloaded: { path: "", type: "bytes" },
                bonus_points: { path: "", type: "float" },
                user_group: { path: "", type: "string" },
                seeding: { path: "", type: "int" },
                seedsize: { path: "", type: "bytes" },
                uploads: { path: "", type: "int" },
                snatched: { path: "", type: "int" },
                tokens: { path: "", type: "int" },
                connectable: { path: "", type: "boolean" },
                required_ratio: { path: "", type: "float" },
                average_seedtime: { path: "", type: "duration" },
                join_date: { path: "", type: "string" },
                custom: [],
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
    const handleSave = async () => {
        setSaving(true);
        setSaveError(null);
        setSaveSuccess(null);

        try {
            if (editorMode === "yaml") {
                if (!yamlCode.trim()) {
                    throw new Error("YAML definition cannot be empty");
                }
                if (isCreatingNew) {
                    await createDefinition(yamlCode, true);
                    setSaveSuccess("Definition created successfully from YAML!");
                } else if (selectedDefSlug) {
                    await updateDefinition(selectedDefSlug, yamlCode, true);
                    setSaveSuccess(`Definition '${selectedDefSlug}' updated successfully!`);
                }
            } else {
                // UI Mode Save
                const cleanSlug = formSlug.trim();
                if (!cleanSlug) throw new Error("Slug is required");
                if (!SLUG_PATTERN.test(cleanSlug)) {
                    throw new Error("Slug can only use lowercase letters, numbers, - and _ (up to 64 characters)");
                }
                if (!formName.trim()) throw new Error("Tracker Name is required");

                const validUrls = formUrls.map((u) => u.trim()).filter((u) => u.length > 0);

                const isMultiStep =
                    steps.length > 1 ||
                    (steps.length === 1 && (
                        (steps[0].name.trim() !== "default" && steps[0].name.trim() !== "") ||
                        steps[0].exports.length > 0
                    ));

                const { customMetricsMap } = formStateToCustomMetrics(steps);

                const convertedSteps: StepDef[] = steps.map((s, idx) => {
                    const headersObj: Record<string, string> = {};
                    s.reqHeaders.forEach((h) => {
                        if (h.key.trim()) headersObj[h.key.trim()] = h.value;
                    });

                    const queryObj: Record<string, string> = {};
                    s.reqQueryParams.forEach((q) => {
                        if (q.key.trim()) queryObj[q.key.trim()] = q.value;
                    });

                    const exportsObj: Record<string, string> = {};
                    s.exports.forEach((e) => {
                        if (e.key.trim()) exportsObj[e.key.trim()] = e.value;
                    });

                    const respObj: ResponseDef = {};
                    const up = serializeField(s.response.uploaded);
                    if (up) respObj.uploaded = up;
                    const down = serializeField(s.response.downloaded);
                    if (down) respObj.downloaded = down;
                    const bp = serializeField(s.response.bonus_points);
                    if (bp) respObj.bonus_points = bp;
                    const ug = serializeField(s.response.user_group);
                    if (ug) respObj.user_group = ug;
                    const seed = serializeField(s.response.seeding);
                    if (seed) respObj.seeding = seed;
                    const sz = serializeField(s.response.seedsize);
                    if (sz) respObj.seedsize = sz;
                    const upl = serializeField(s.response.uploads);
                    if (upl) respObj.uploads = upl;
                    const snat = serializeField(s.response.snatched);
                    if (snat) respObj.snatched = snat;
                    const tok = serializeField(s.response.tokens);
                    if (tok) respObj.tokens = tok;
                    const conn = serializeField(s.response.connectable);
                    if (conn) respObj.connectable = conn;
                    const reqR = serializeField(s.response.required_ratio);
                    if (reqR) respObj.required_ratio = reqR;
                    const avgSt = serializeField(s.response.average_seedtime);
                    if (avgSt) respObj.average_seedtime = avgSt;
                    const jd = serializeField(s.response.join_date);
                    if (jd) respObj.join_date = jd;

                    const stepCustomFields = (s.response.custom || [])
                        .filter((c) => c.key.trim() && c.path.trim())
                        .map((c) => ({
                            key: c.key.trim(),
                            type: c.type,
                            path: c.path.includes(",")
                                ? c.path.split(",").map((p) => p.trim()).filter(Boolean)
                                : c.path.trim(),
                        }));
                    if (stepCustomFields.length > 0) {
                        respObj.custom = stepCustomFields;
                    }

                    return {
                        name: s.name.trim() || `step_${idx + 1}`,
                        request: {
                            path: s.reqPath.trim(),
                            method: s.reqMethod,
                            headers: Object.keys(headersObj).length > 0 ? headersObj : undefined,
                            query_params: Object.keys(queryObj).length > 0 ? queryObj : undefined,
                            body: s.reqBody.trim() || undefined,
                        },
                        exports: Object.keys(exportsObj).length > 0 ? exportsObj : undefined,
                        response: respObj,
                    };
                });

                const finalMetrics = Array.from(new Set([...REQUIRED_METRICS, ...formMetrics])) as StandardMetricKey[];
                const finalUserGroups: UserGroup[] | undefined = formStateToUserGroups(userGroups);
                const finalMilestones: Milestone[] | undefined = formStateToMilestones(milestones);
                const finalBonusConversion = formStateToBonusConversion(bonusConversion);

                let defPayload: DefinitionDTO;
                if (steps.length === 0) {
                    defPayload = {
                        slug: cleanSlug,
                        name: formName.trim(),
                        abbr: formAbbr.trim() || undefined,
                        default_urls: validUrls,
                        metrics: finalMetrics,
                        custom_metrics: customMetricsMap,
                        bonus_conversion: finalBonusConversion,
                        user_groups: finalUserGroups,
                        milestones: finalMilestones,
                        actions: actions,
                    };
                } else if (isMultiStep) {
                    defPayload = {
                        slug: cleanSlug,
                        name: formName.trim(),
                        abbr: formAbbr.trim() || undefined,
                        default_urls: validUrls,
                        metrics: finalMetrics,
                        custom_metrics: customMetricsMap,
                        bonus_conversion: finalBonusConversion,
                        user_groups: finalUserGroups,
                        milestones: finalMilestones,
                        steps: convertedSteps,
                        actions: actions,
                    };
                } else {
                    defPayload = {
                        slug: cleanSlug,
                        name: formName.trim(),
                        abbr: formAbbr.trim() || undefined,
                        default_urls: validUrls,
                        metrics: finalMetrics,
                        custom_metrics: customMetricsMap,
                        bonus_conversion: finalBonusConversion,
                        user_groups: finalUserGroups,
                        milestones: finalMilestones,
                        request: convertedSteps[0].request,
                        response: convertedSteps[0].response,
                        actions: actions,
                    };
                }

                if (isCreatingNew) {
                    await createDefinition(defPayload, false);
                    if (stagedIconFile) {
                        try {
                            await uploadDefinitionIcon(cleanSlug, stagedIconFile);
                        } catch (iconErr) {
                            console.error("Failed to upload staged icon", iconErr);
                        }
                    }
                    setSaveSuccess(`Created definition '${cleanSlug}' successfully!`);
                    setSelectedDefSlug(cleanSlug);
                    setIsCreatingNew(false);
                    setStagedIconFile(null);
                    setStagedIconPreview(null);
                    setIconKey(Date.now());
                } else if (selectedDefSlug) {
                    await updateDefinition(selectedDefSlug, defPayload, false);
                    setSaveSuccess(`Updated definition '${selectedDefSlug}' successfully!`);
                }
            }

            // Refresh list
            await refreshDefinitions();
        } catch (err: unknown) {
            setSaveError(getApiErrorMessage(err, "Failed to save definition"));
        } finally {
            setSaving(false);
        }
    };

    // Filtered definition list
    const filteredDefs = definitions.filter((d) => {
        const query = searchTerm.toLowerCase();
        return (
            d.slug.includes(query) ||
            d.abbr?.toLowerCase().includes(query) ||
            d.name?.toLowerCase().includes(query) ||
            d.default_urls?.some((u) => u.toLowerCase().includes(query)) ||
            d.metrics?.some(
                (m) =>
                    m.toLowerCase().includes(query) ||
                    METRIC_REGISTRY[m as MetricKey]?.label.toLowerCase().includes(query)
            )
        );
    });

    const isEditorOpen = isCreatingNew || selectedDefSlug !== null;

    // Editor tabs definition
    const editorTabs: Array<{
        id: "general" | "scraping" | "groups" | "milestones" | "bonus";
        label: string;
        icon: React.ReactNode;
        badge: React.ReactNode;
    }> = [
        {
            id: "general",
            label: "Info",
            icon: (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                </svg>
            ),
            badge: (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {formMetrics.length}
                </span>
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
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        steps.length === 0
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                            : "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60"
                    }`}
                >
                    {steps.length === 0 ? "0" : steps.length}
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
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        userGroups.length > 0
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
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
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        milestones.length > 0
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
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
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        (bonusConversion.upload.tiers.length + bonusConversion.tokens.tiers.length) > 0
                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                    }`}
                >
                    {bonusConversion.upload.tiers.length + bonusConversion.tokens.tiers.length}
                </span>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Tracker Definitions</h2>
                </div>
                {!isEditorOpen && (
                    <button
                        type="button"
                        onClick={openCreateNew}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        Create Definition
                    </button>
                )}
            </div>

            {/* EDITOR VIEW */}
            {isEditorOpen ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden space-y-6 p-6 animate-in fade-in duration-150">
                    {/* Editor Navigation Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={handleBackToList}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors cursor-pointer"
                                title="Back to list"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                                </svg>
                            </button>
                            <div className="flex items-center gap-2">
                                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                                    {isCreatingNew ? "New Tracker Definition" : `Edit Definition: ${formName || selectedDefSlug}`}
                                </h3>
                                {selectedDefSlug && (
                                    <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60">
                                        {selectedDefSlug}
                                    </span>
                                )}
                                {selectedDefSlug && hasUserscript(selectedDefSlug) && (
                                    <button
                                        type="button"
                                        onClick={() => handleOpenUserscript(selectedDefSlug, formName || selectedDefSlug)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 hover:text-emerald-800 transition-colors cursor-pointer shadow-2xs"
                                    >
                                        <span>Userscript Available</span>
                                        <span className="text-[11px]">↗</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* View Switcher Pill: UI Form vs Plain YAML */}
                        <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                            <button
                                type="button"
                                onClick={() => switchMode("ui")}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                                    editorMode === "ui"
                                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                                }`}
                            >
                                UI Form View
                            </button>
                            <button
                                type="button"
                                onClick={() => switchMode("yaml")}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                                    editorMode === "yaml"
                                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                                }`}
                            >
                                Plain YAML Editor
                            </button>
                        </div>
                    </div>

                    {/* Alerts */}
                    {saveError && (
                        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
                            <span>{saveError}</span>
                            <button type="button" onClick={() => setSaveError(null)} className="text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-200 font-bold ml-2">
                                ✕
                            </button>
                        </div>
                    )}
                    {saveSuccess && (
                        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                </svg>
                                <span>{saveSuccess}</span>
                            </div>
                            <button type="button" onClick={() => setSaveSuccess(null)} className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 font-bold ml-2">
                                ✕
                            </button>
                        </div>
                    )}

                    {/* PLAIN YAML EDITOR */}
                    {editorMode === "yaml" ? (
                        <div className="space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-600 dark:text-slate-400">
                                <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-800 dark:text-slate-200">YAML Definition</span>
                                    <span className="text-slate-400 dark:text-slate-500">•</span>
                                    <span>
                                        Supports Go templates (e.g.{" "}
                                        <code className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1 py-0.5 rounded font-mono text-[11px] text-blue-700 dark:text-blue-400">
                                            &#123;&#123; .APIKey &#125;&#125;
                                        </code>
                                        ,{" "}
                                        <code className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1 py-0.5 rounded font-mono text-[11px] text-blue-700 dark:text-blue-400">
                                            &#123;&#123; .Vars.variable &#125;&#125;
                                        </code>
                                        )
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        navigator.clipboard.writeText(yamlCode);
                                        setSaveSuccess("YAML copied to clipboard!");
                                        setTimeout(() => setSaveSuccess(null), 2000);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
                                >
                                    <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                    </svg>
                                    Copy YAML
                                </button>
                            </div>

                            {loadingYaml ? (
                                <div className="p-16 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-center gap-2">
                                    <svg className="w-4 h-4 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                    Loading YAML source...
                                </div>
                            ) : (
                                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xs focus-within:ring-2 focus-within:ring-blue-600/20 focus-within:border-blue-600">
                                    <textarea
                                        rows={22}
                                        value={yamlCode}
                                        onChange={(e) => setYamlCode(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Tab") {
                                                e.preventDefault();
                                                const start = e.currentTarget.selectionStart;
                                                const end = e.currentTarget.selectionEnd;
                                                const val = e.currentTarget.value;
                                                setYamlCode(val.substring(0, start) + "  " + val.substring(end));
                                                setTimeout(() => {
                                                    e.currentTarget.selectionStart = e.currentTarget.selectionEnd = start + 2;
                                                }, 0);
                                            }
                                        }}
                                        spellCheck={false}
                                        className="w-full p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-100 bg-slate-50/40 dark:bg-slate-950/50 resize-y focus:outline-none focus:bg-white dark:focus:bg-slate-900 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                        placeholder="# Paste or type YAML definition here..."
                                    />
                                </div>
                            )}
                        </div>
                    ) : (
                        /* UI FORM TABS VIEW */
                        <div className="space-y-6">
                            {/* Horizontal Tabs Navigation Bar */}
                            <div className="border-b border-slate-200 dark:border-slate-800 -mx-6 px-6">
                                <nav className="flex space-x-1 sm:space-x-3 overflow-x-auto scrollbar-none pb-px" aria-label="Editor Tabs">
                                    {editorTabs.map((tab) => {
                                        const isActive = activeTab === tab.id;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setActiveTab(tab.id)}
                                                className={`group inline-flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 font-semibold text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer ${
                                                    isActive
                                                        ? "border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400"
                                                        : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
                                                }`}
                                            >
                                                <span className={isActive ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300"}>
                                                    {tab.icon}
                                                </span>
                                                <span>{tab.label}</span>
                                                {tab.badge}
                                            </button>
                                        );
                                    })}
                                </nav>
                            </div>

                            {/* Active Tab Content Panel */}
                            <div>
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
                                        formMetrics={formMetrics}
                                        setFormMetrics={setFormMetrics}
                                        selectedDefSlug={selectedDefSlug}
                                        iconKey={iconKey}
                                        uploadingIcon={uploadingIcon}
                                        iconError={iconError}
                                        iconSuccess={iconSuccess}
                                        stagedIconPreview={stagedIconPreview}
                                        stagedIconFile={stagedIconFile}
                                        handleIconFileChange={handleIconFileChange}
                                        handleDeleteIcon={handleDeleteIcon}
                                        steps={steps}
                                    />
                                )}

                                {activeTab === "scraping" && (
                                    <ScrapingPipelineSection
                                        steps={steps}
                                        setSteps={setSteps}
                                        activeStepIndex={activeStepIndex}
                                        setActiveStepIndex={setActiveStepIndex}
                                        handleAddStep={handleAddStep}
                                        handleDeleteStep={handleDeleteStep}
                                        updateCurrentStep={updateCurrentStep}
                                        updateStepResponseField={updateStepResponseField}
                                    />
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
                            </div>
                        </div>
                    )}

                    {/* Bottom Save / Actions Bar */}
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <button
                            type="button"
                            onClick={handleBackToList}
                            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                        >
                            {saving && (
                                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                            )}
                            {isCreatingNew ? "Create Definition" : "Save Changes"}
                        </button>
                    </div>
                </div>
            ) : (
                /* DEFINITIONS DIRECTORY / LIST VIEW */
                <div className="space-y-4">
                    {/* Search Bar */}
                    <div className="relative">
                        <svg className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                        </svg>
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search definitions by ID, name, or domain..."
                            className="w-full pl-10 pr-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-xl shadow-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                    </div>

                    {listError && (
                        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                            Failed to load definitions: {listError}
                        </div>
                    )}

                    {loadingList ? (
                        <div className="p-16 text-center text-xs text-slate-400 dark:text-slate-500 flex flex-col items-center justify-center gap-2">
                            <svg className="w-5 h-5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            <span>Loading definitions directory...</span>
                        </div>
                    ) : filteredDefs.length === 0 ? (
                        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                            <p className="font-semibold text-slate-700 dark:text-slate-300">No Definitions Match Your Query</p>
                            <p className="text-slate-400 dark:text-slate-500">Try refining your search term or click "Create Definition" above.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredDefs.map((def) => {
                                const urls = def.default_urls || [];
                                return (
                                    <div
                                        key={def.slug}
                                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <TrackerAvatar slug={def.slug} label={def.abbr} name={def.name} size="sm" variant="blue" iconKey={iconKey} />
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-black bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 shrink-0">
                                                            {def.abbr || def.slug}
                                                        </span>
                                                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{def.name || def.slug}</h3>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {hasUserscript(def.slug) && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleOpenUserscript(def.slug, def.name || def.slug);
                                                            }}
                                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 hover:text-emerald-800 transition-colors cursor-pointer shrink-0"
                                                            title="Open browser userscript"
                                                        >
                                                            <span>Userscript Available</span>
                                                            <span className="text-[9px]">↗</span>
                                                        </button>
                                                    )}
                                                    {def.steps && def.steps.length > 1 ? (
                                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/60 shrink-0">
                                                            {def.steps.length} Steps
                                                        </span>
                                                    ) : (!def.steps || def.steps.length === 0) && (!def.request || (!def.request.path && Object.keys(def.request.headers || {}).length === 0)) ? (
                                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 shrink-0">
                                                            Manual
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>

                                            {/* Default URLs */}
                                            {urls.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {urls.map((url, i) => (
                                                        <span
                                                            key={i}
                                                            className="text-[11px] font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md truncate max-w-full"
                                                        >
                                                            {url}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            {/* Supported Metrics */}
                                            <div className="space-y-1 pt-0.5">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {def.metrics && def.metrics.length > 0 ? (
                                                        def.metrics.map((m) => {
                                                            const config = METRIC_REGISTRY[m as MetricKey];
                                                            const displayLabel =
                                                                m === "upload"
                                                                    ? "Upload"
                                                                    : m === "download"
                                                                    ? "Download"
                                                                    : config?.shortLabel || config?.label || m;
                                                            return (
                                                                <span
                                                                    key={m}
                                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                                                        config?.badgeColor || "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                                                                    }`}
                                                                    title={config?.description || m}
                                                                >
                                                                    {displayLabel}
                                                                </span>
                                                            );
                                                        })
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">
                                                            No metrics configured
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium truncate max-w-[55%]">
                                                {def.steps && def.steps.length > 0
                                                    ? `${def.steps.length} Steps (${def.steps.map((s) => s.name).join(" → ")})`
                                                    : def.request?.path || "Manual (no scrape steps)"}
                                            </span>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditDefinition(def)}
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer shadow-xs"
                                                >
                                                    <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                                                    </svg>
                                                    View / Edit
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            <UserscriptDrawer {...userscript.drawerProps} />
        </div>
    );
}
