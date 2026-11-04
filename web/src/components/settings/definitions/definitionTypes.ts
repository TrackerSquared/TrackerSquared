import type {
    DefinitionDTO,
    FieldExtractor,
    StepDef,
    UserGroup,
    Milestone,
    BonusConversion,
    BonusTier,
    CustomField,
} from "../../../types/tracker";

export interface KeyValueItem {
    key: string;
    value: string;
}

export interface CustomMetricFormItem {
    id: string;
    key: string;
    type: "int" | "float" | "bytes" | "boolean" | "duration" | "string";
    path: string;
}

export interface StepFormState {
    id: string;
    name: string;
    reqPath: string;
    reqMethod: string;
    reqHeaders: KeyValueItem[];
    reqQueryParams: KeyValueItem[];
    reqBody: string;
    exports: KeyValueItem[];
    response: {
        uploaded: FieldExtractor;
        downloaded: FieldExtractor;
        bonus_points: FieldExtractor;
        user_group: FieldExtractor;
        seeding: FieldExtractor;
        seedsize: FieldExtractor;
        uploads: FieldExtractor;
        snatched: FieldExtractor;
        tokens: FieldExtractor;
        connectable: FieldExtractor;
        required_ratio: FieldExtractor;
        average_seedtime: FieldExtractor;
        join_date: FieldExtractor;
        custom: CustomMetricFormItem[];
    };
}

export interface UnlockFormItem {
    id: string;
    type: string;
    count?: number;
    one_time?: boolean;
}

export interface UserGroupFormState {
    id: string;
    name: string;
    tier: number;
    type?: string;
    note?: string;
    track: string;
    requirements: {
        upload: string;
        ratio: string;
        seedsize: string;
        account_age: string;
        download: string;
        uploads: string;
        bonus_points: string;
    };
    demotion: {
        max_ratio: string;
        ratio: string;
        upload: string;
    };
    unlocks: UnlockFormItem[];
}

export interface MilestoneFormState {
    id: string;
    name: string;
    requirements: {
        upload: string;
        ratio: string;
        seedsize: string;
        account_age: string;
        download: string;
        uploads: string;
        bonus_points: string;
    };
    unlocks: UnlockFormItem[];
}

export interface BonusTierFormItem {
    id: string;
    points: number | string;
    value: number | string;
}

export interface BonusConversionTargetFormState {
    enabled: boolean;
    note: string;
    limits: {
        ratio_above: string;
        upload_above: string;
        max_buffer: string;
    };
    tiers: BonusTierFormItem[];
}

export interface BonusConversionFormState {
    upload: BonusConversionTargetFormState;
    tokens: BonusConversionTargetFormState;
}

export const RESPONSE_FIELDS: {
    key: keyof Omit<StepFormState["response"], "custom">;
    label: string;
    defaultType: string;
    description: string;
}[] = [
    { key: "uploaded", label: "Uploaded", defaultType: "bytes", description: "Total uploaded bytes" },
    { key: "downloaded", label: "Downloaded", defaultType: "bytes", description: "Total downloaded bytes" },
    { key: "bonus_points", label: "Bonus Points", defaultType: "float", description: "Bonus points / karma balance" },
    { key: "user_group", label: "User Group", defaultType: "string", description: "Class / rank name" },
    { key: "seeding", label: "Seeding Torrents", defaultType: "int", description: "Number of active seeding torrents" },
    { key: "seedsize", label: "Seed Size", defaultType: "bytes", description: "Total size of active seeded torrents" },
    { key: "uploads", label: "Uploads Count", defaultType: "int", description: "Total torrents uploaded" },
    { key: "snatched", label: "Snatched Count", defaultType: "int", description: "Total torrents snatched" },
    { key: "tokens", label: "Tokens", defaultType: "int", description: "Freeleech / FL tokens" },
    { key: "connectable", label: "Connectable", defaultType: "boolean", description: "Connectable / port status" },
    { key: "required_ratio", label: "Required Ratio", defaultType: "float", description: "Minimum required ratio" },
    { key: "average_seedtime", label: "Avg Seedtime", defaultType: "duration", description: "Average torrent seed time (duration)" },
    { key: "join_date", label: "Join Date", defaultType: "string", description: "Account join date / registration timestamp" },
];

export const UNLOCK_PRESETS = [
    { value: "inviteForums", label: "Invite Forums Unlock" },
    { value: "invites", label: "Invites Granted" },
    { value: "freeleech", label: "Personal Freeleech" },
    { value: "custom", label: "Custom Privilege" },
];

// Unit helper functions
export function formatByteSize(bytes: number | string | undefined | null): string {
    if (bytes == null || bytes === "") return "";
    if (typeof bytes === "string") {
        if (/[A-Za-z]/.test(bytes)) return bytes.trim();
        const parsed = Number(bytes);
        if (isNaN(parsed)) return bytes;
        bytes = parsed;
    }
    if (bytes === 0) return "0B";

    const units = [
        { label: "TiB", val: 1024 * 1024 * 1024 * 1024 },
        { label: "GiB", val: 1024 * 1024 * 1024 },
        { label: "MiB", val: 1024 * 1024 },
        { label: "KiB", val: 1024 },
        { label: "B", val: 1 },
    ];

    for (const u of units) {
        if (bytes >= u.val) {
            const num = bytes / u.val;
            return Number.isInteger(num) ? `${num}${u.label}` : `${parseFloat(num.toFixed(2))}${u.label}`;
        }
    }
    return `${bytes}B`;
}

export function parseByteSize(val: string | number | undefined | null): number | undefined {
    if (val == null || val === "") return undefined;
    if (typeof val === "number") return val;

    const trimmed = String(val).trim();
    if (!trimmed) return undefined;
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
        return Math.round(Number(trimmed));
    }

    const match = trimmed.match(/^([\d.]+)\s*([KMGTP]?i?B)$/i);
    if (!match) {
        const num = parseFloat(trimmed);
        return isNaN(num) ? undefined : Math.round(num);
    }

    const num = parseFloat(match[1]);
    const unit = match[2].toUpperCase();

    const multipliers: Record<string, number> = {
        B: 1,
        KB: 1000,
        KIB: 1024,
        MB: 1000 * 1000,
        MIB: 1024 * 1024,
        GB: 1000 * 1000 * 1000,
        GIB: 1024 * 1024 * 1024,
        TB: 1000 * 1000 * 1000 * 1000,
        TIB: 1024 * 1024 * 1024 * 1024,
        PB: 1000 * 1000 * 1000 * 1000 * 1000,
        PIB: 1024 * 1024 * 1024 * 1024 * 1024,
    };

    const mult = multipliers[unit] || 1;
    return Math.round(num * mult);
}

export function formatDurationSeconds(seconds: number | string | undefined | null): string {
    if (seconds == null || seconds === "") return "";
    if (typeof seconds === "string") {
        if (/[A-Za-z]/.test(seconds)) return seconds.trim();
        const parsed = Number(seconds);
        if (isNaN(parsed)) return seconds;
        seconds = parsed;
    }
    if (seconds === 0) return "0s";

    // 365 days = 31536000s
    if (seconds % 31536000 === 0) return `${seconds / 31536000}y`;
    // 30 days = 2592000s
    if (seconds % 2592000 === 0) return `${seconds / 2592000}M`;
    // 7 days = 604800s
    if (seconds % 604800 === 0) return `${seconds / 604800}W`;
    // 1 day = 86400s
    if (seconds % 86400 === 0) return `${seconds / 86400}d`;
    // 1 hour = 3600s
    if (seconds % 3600 === 0) return `${seconds / 3600}h`;

    return `${seconds}s`;
}

export function parseDurationSeconds(val: string | number | undefined | null): number | undefined {
    if (val == null || val === "") return undefined;
    if (typeof val === "number") return val;

    const trimmed = String(val).trim();
    if (!trimmed) return undefined;
    if (/^\d+$/.test(trimmed)) {
        return parseInt(trimmed, 10);
    }

    const re = /(\d*\.?\d+)\s*([a-zA-Z]+)/g;
    let match: RegExpExecArray | null;
    let total = 0;
    let matchedAny = false;

    const unitMap: Record<string, number> = {
        h: 3600,
        H: 3600,
        hours: 3600,
        d: 86400,
        D: 86400,
        days: 86400,
        w: 604800,
        W: 604800,
        week: 604800,
        weeks: 604800,
        m: 60, // minutes
        M: 2592000, // 30 days
        month: 2592000,
        months: 2592000,
        y: 31536000, // 365 days
        Y: 31536000,
        year: 31536000,
        years: 31536000,
        s: 1,
    };

    while ((match = re.exec(trimmed)) !== null) {
        matchedAny = true;
        const num = parseFloat(match[1]);
        const unit = match[2];
        const mult = unitMap[unit] ?? (unitMap[unit.toLowerCase()] || 1);
        total += Math.round(num * mult);
    }

    if (!matchedAny) {
        const num = parseInt(trimmed, 10);
        return isNaN(num) ? undefined : num;
    }

    return total;
}

export function parseField(extractor: FieldExtractor | null | undefined, defaultType = "bytes"): FieldExtractor {
    if (!extractor) return { path: "", type: defaultType };
    let pathStr = "";
    if (Array.isArray(extractor.path)) {
        pathStr = extractor.path.join(", ");
    } else if (extractor.path) {
        pathStr = String(extractor.path);
    }
    return {
        path: pathStr,
        type: extractor.type || defaultType,
    };
}

export function serializeField(extractor: FieldExtractor): FieldExtractor | undefined {
    const raw = String(extractor.path || "").trim();
    if (!raw) return undefined;
    if (raw.includes(",")) {
        const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
        return { path: parts, type: extractor.type || "string" };
    }
    return { path: raw, type: extractor.type || "string" };
}

export function stepDefToFormState(step: StepDef, index: number): StepFormState {
    const resp = step.response || {};
    const respAny = resp as unknown as Record<string, FieldExtractor | undefined>;
    const up = resp.uploaded || resp.upload;
    const down = resp.downloaded || resp.download;
    const reqAny = step.request as unknown as Record<string, Record<string, string> | undefined>;

    const customFields: CustomMetricFormItem[] = (resp.custom || []).map((cf, cIdx) => ({
        id: `cf-${cIdx}-${cf.key}`,
        key: cf.key,
        type: (cf.type as CustomMetricFormItem["type"]) || "int",
        path: Array.isArray(cf.path) ? cf.path.join(", ") : String(cf.path || ""),
    }));

    return {
        id: `step-${Date.now()}-${index}-${Math.random()}`,
        name: step.name || (index === 0 ? "index" : `step_${index + 1}`),
        reqPath: step.request?.path || "",
        reqMethod: step.request?.method || "GET",
        reqHeaders: Object.entries(step.request?.headers || {}).map(([k, v]) => ({ key: k, value: v })),
        reqQueryParams: Object.entries(step.request?.query_params || reqAny?.queryParams || {}).map(([k, v]) => ({ key: k, value: v })),
        reqBody: step.request?.body || "",
        exports: Object.entries(step.exports || {}).map(([k, v]) => ({ key: k, value: v })),
        response: {
            uploaded: parseField(up, "bytes"),
            downloaded: parseField(down, "bytes"),
            bonus_points: parseField(resp.bonus_points || respAny?.bonusPoints, "float"),
            user_group: parseField(resp.user_group || respAny?.userGroup, "string"),
            seeding: parseField(resp.seeding, "int"),
            seedsize: parseField(resp.seedsize, "bytes"),
            uploads: parseField(resp.uploads, "int"),
            snatched: parseField(resp.snatched, "int"),
            tokens: parseField(resp.tokens, "int"),
            connectable: parseField(resp.connectable, "boolean"),
            required_ratio: parseField(resp.required_ratio || respAny?.requiredRatio, "float"),
            average_seedtime: parseField(resp.average_seedtime || respAny?.averageSeedtime, "duration"),
            join_date: parseField(resp.join_date || respAny?.joinDate, "string"),
            custom: customFields,
        },
    };
}

export function singleStepToFormState(def: DefinitionDTO): StepFormState {
    const req = def.request;
    const reqAny = req as unknown as Record<string, Record<string, string> | undefined>;
    const resp = def.response || {};
    const respAny = resp as unknown as Record<string, FieldExtractor | undefined>;
    const up = resp.uploaded || resp.upload;
    const down = resp.downloaded || resp.download;

    const customFields: CustomMetricFormItem[] = (resp.custom || []).map((cf, cIdx) => ({
        id: `cf-${cIdx}-${cf.key}`,
        key: cf.key,
        type: (cf.type as CustomMetricFormItem["type"]) || "int",
        path: Array.isArray(cf.path) ? cf.path.join(", ") : String(cf.path || ""),
    }));

    return {
        id: `step-${Date.now()}-default`,
        name: "default",
        reqPath: req?.path || "",
        reqMethod: req?.method || "GET",
        reqHeaders: Object.entries(req?.headers || {}).map(([k, v]) => ({ key: k, value: v })),
        reqQueryParams: Object.entries(req?.query_params || reqAny?.queryParams || {}).map(([k, v]) => ({ key: k, value: v })),
        reqBody: req?.body || "",
        exports: [],
        response: {
            uploaded: parseField(up, "bytes"),
            downloaded: parseField(down, "bytes"),
            bonus_points: parseField(resp.bonus_points || respAny?.bonusPoints, "float"),
            user_group: parseField(resp.user_group || respAny?.userGroup, "string"),
            seeding: parseField(resp.seeding, "int"),
            seedsize: parseField(resp.seedsize, "bytes"),
            uploads: parseField(resp.uploads, "int"),
            snatched: parseField(resp.snatched, "int"),
            tokens: parseField(resp.tokens, "int"),
            connectable: parseField(resp.connectable, "boolean"),
            required_ratio: parseField(resp.required_ratio || respAny?.requiredRatio, "float"),
            average_seedtime: parseField(resp.average_seedtime || respAny?.averageSeedtime, "duration"),
            join_date: parseField(resp.join_date || respAny?.joinDate, "string"),
            custom: customFields,
        },
    };
}

export function userGroupToFormState(ug: UserGroup, index: number): UserGroupFormState {
    const req = ug.requirements || {};
    const dem = ug.demotion || {};
    return {
        id: ug.id || `group-${index}-${ug.name}`,
        name: ug.name || "",
        tier: ug.tier ?? index,
        type: ug.type || "",
        note: ug.note || "",
        track: ug.track || "",
        requirements: {
            upload: formatByteSize(req.upload),
            ratio: req.ratio != null ? String(req.ratio) : "",
            seedsize: formatByteSize(req.seedsize),
            account_age: formatDurationSeconds(req.account_age),
            download: formatByteSize(req.download),
            uploads: req.uploads != null ? String(req.uploads) : "",
            bonus_points: req.bonus_points != null ? String(req.bonus_points) : "",
        },
        demotion: {
            max_ratio: dem.max_ratio != null ? String(dem.max_ratio) : "",
            ratio: dem.ratio != null ? String(dem.ratio) : "",
            upload: formatByteSize(dem.upload),
        },
        unlocks: (ug.unlocks || []).map((u, uIdx) => ({
            id: `unlock-${index}-${uIdx}`,
            type: u.type || "",
            count: u.count,
            one_time: u.one_time,
        })),
    };
}

export function milestoneToFormState(m: Milestone, index: number): MilestoneFormState {
    const req = m.requirements || {};
    return {
        id: m.id || `milestone-${index}-${m.name}`,
        name: m.name || "",
        requirements: {
            upload: formatByteSize(req.upload),
            ratio: req.ratio != null ? String(req.ratio) : "",
            seedsize: formatByteSize(req.seedsize),
            account_age: formatDurationSeconds(req.account_age),
            download: formatByteSize(req.download),
            uploads: req.uploads != null ? String(req.uploads) : "",
            bonus_points: req.bonus_points != null ? String(req.bonus_points) : "",
        },
        unlocks: (m.unlocks || []).map((u, uIdx) => ({
            id: `m-unlock-${index}-${uIdx}`,
            type: u.type || "",
            count: u.count,
            one_time: u.one_time,
        })),
    };
}

export function bonusConversionToFormState(bc?: BonusConversion): BonusConversionFormState {
    const up = bc?.upload;
    const tok = bc?.tokens;

    return {
        upload: {
            enabled: Boolean(up && ((up.tiers && up.tiers.length > 0) || up.limits || up.note)),
            note: up?.note || "",
            limits: {
                ratio_above: up?.limits?.ratio_above != null ? String(up.limits.ratio_above) : "",
                upload_above: formatByteSize(up?.limits?.upload_above),
                max_buffer: formatByteSize(up?.limits?.max_buffer),
            },
            tiers: (up?.tiers || []).map((t, idx) => ({
                id: `tier-up-${idx}`,
                points: t.points,
                value: formatByteSize(t.value),
            })),
        },
        tokens: {
            enabled: Boolean(tok && ((tok.tiers && tok.tiers.length > 0) || tok.limits || tok.note)),
            note: tok?.note || "",
            limits: {
                ratio_above: tok?.limits?.ratio_above != null ? String(tok.limits.ratio_above) : "",
                upload_above: formatByteSize(tok?.limits?.upload_above),
                max_buffer: formatByteSize(tok?.limits?.max_buffer),
            },
            tiers: (tok?.tiers || []).map((t, idx) => ({
                id: `tier-tok-${idx}`,
                points: t.points,
                value: t.value,
            })),
        },
    };
}

export function formStateToUserGroups(groups: UserGroupFormState[]): UserGroup[] | undefined {
    if (groups.length === 0) return undefined;
    return groups.map((g) => {
        const reqObj: Record<string, unknown> = {};
        const up = parseByteSize(g.requirements.upload);
        if (up != null) reqObj.upload = up;
        if (g.requirements.ratio.trim()) reqObj.ratio = parseFloat(g.requirements.ratio);
        const sz = parseByteSize(g.requirements.seedsize);
        if (sz != null) reqObj.seedsize = sz;
        const age = parseDurationSeconds(g.requirements.account_age);
        if (age != null) reqObj.account_age = age;
        const down = parseByteSize(g.requirements.download);
        if (down != null) reqObj.download = down;
        if (g.requirements.uploads.trim()) reqObj.uploads = parseInt(g.requirements.uploads, 10);
        if (g.requirements.bonus_points.trim()) reqObj.bonus_points = parseFloat(g.requirements.bonus_points);

        const demObj: Record<string, unknown> = {};
        if (g.demotion.max_ratio.trim()) demObj.max_ratio = parseFloat(g.demotion.max_ratio);
        if (g.demotion.ratio.trim()) demObj.ratio = parseFloat(g.demotion.ratio);
        const demUp = parseByteSize(g.demotion.upload);
        if (demUp != null) demObj.upload = demUp;

        const unlocks = g.unlocks
            .filter((u) => u.type.trim().length > 0)
            .map((u) => ({
                type: u.type.trim(),
                count: u.count != null && !isNaN(u.count) ? u.count : undefined,
                one_time: u.one_time ? true : undefined,
            }));

        const ug: UserGroup = {
            name: g.name.trim(),
            tier: g.tier,
            type: g.type?.trim() || undefined,
            note: g.note?.trim() || undefined,
            track: g.track.trim() || undefined,
            requirements: Object.keys(reqObj).length > 0 ? (reqObj as UserGroup["requirements"]) : undefined,
            demotion: Object.keys(demObj).length > 0 ? (demObj as UserGroup["demotion"]) : undefined,
            unlocks: unlocks.length > 0 ? unlocks : undefined,
        };
        return ug;
    });
}

export function formStateToMilestones(milestones: MilestoneFormState[]): Milestone[] | undefined {
    if (milestones.length === 0) return undefined;
    return milestones.map((m) => {
        const reqObj: Record<string, unknown> = {};
        const up = parseByteSize(m.requirements.upload);
        if (up != null) reqObj.upload = up;
        if (m.requirements.ratio.trim()) reqObj.ratio = parseFloat(m.requirements.ratio);
        const sz = parseByteSize(m.requirements.seedsize);
        if (sz != null) reqObj.seedsize = sz;
        const age = parseDurationSeconds(m.requirements.account_age);
        if (age != null) reqObj.account_age = age;
        const down = parseByteSize(m.requirements.download);
        if (down != null) reqObj.download = down;
        if (m.requirements.uploads.trim()) reqObj.uploads = parseInt(m.requirements.uploads, 10);
        if (m.requirements.bonus_points.trim()) reqObj.bonus_points = parseFloat(m.requirements.bonus_points);

        const unlocks = m.unlocks
            .filter((u) => u.type.trim().length > 0)
            .map((u) => ({
                type: u.type.trim(),
                count: u.count != null && !isNaN(u.count) ? u.count : undefined,
                one_time: u.one_time ? true : undefined,
            }));

        const ms: Milestone = {
            name: m.name.trim(),
            requirements: reqObj as Milestone["requirements"],
            unlocks: unlocks.length > 0 ? unlocks : undefined,
        };
        return ms;
    });
}

export function formStateToBonusConversion(bc: BonusConversionFormState): BonusConversion | undefined {
    let hasAny = false;
    const result: BonusConversion = {};

    if (bc.upload.enabled) {
        const limitsObj: Record<string, unknown> = {};
        if (bc.upload.limits.ratio_above.trim()) limitsObj.ratio_above = parseFloat(bc.upload.limits.ratio_above);
        const upAbove = parseByteSize(bc.upload.limits.upload_above);
        if (upAbove != null) limitsObj.upload_above = upAbove;
        const maxBuf = parseByteSize(bc.upload.limits.max_buffer);
        if (maxBuf != null) limitsObj.max_buffer = maxBuf;

        const tiers: BonusTier[] = bc.upload.tiers
            .filter((t) => Number(t.points) > 0)
            .map((t) => {
                const val = parseByteSize(t.value) ?? Number(t.value);
                return {
                    points: Number(t.points),
                    value: val,
                };
            });

        if (tiers.length > 0 || Object.keys(limitsObj).length > 0 || bc.upload.note.trim()) {
            hasAny = true;
            result.upload = {
                note: bc.upload.note.trim() || undefined,
                limits: Object.keys(limitsObj).length > 0 ? limitsObj : undefined,
                tiers: tiers.length > 0 ? tiers : undefined,
            };
        }
    }

    if (bc.tokens.enabled) {
        const limitsObj: Record<string, unknown> = {};
        if (bc.tokens.limits.ratio_above.trim()) limitsObj.ratio_above = parseFloat(bc.tokens.limits.ratio_above);
        const upAbove = parseByteSize(bc.tokens.limits.upload_above);
        if (upAbove != null) limitsObj.upload_above = upAbove;
        const maxBuf = parseByteSize(bc.tokens.limits.max_buffer);
        if (maxBuf != null) limitsObj.max_buffer = maxBuf;

        const tiers: BonusTier[] = bc.tokens.tiers
            .filter((t) => Number(t.points) > 0)
            .map((t) => ({
                points: Number(t.points),
                value: Number(t.value),
            }));

        if (tiers.length > 0 || Object.keys(limitsObj).length > 0 || bc.tokens.note.trim()) {
            hasAny = true;
            result.tokens = {
                note: bc.tokens.note.trim() || undefined,
                limits: Object.keys(limitsObj).length > 0 ? limitsObj : undefined,
                tiers: tiers.length > 0 ? tiers : undefined,
            };
        }
    }

    return hasAny ? result : undefined;
}

export function formStateToCustomMetrics(steps: StepFormState[]): {
    customMetricsMap?: Record<string, string>;
    customResponseFields: CustomField[];
} {
    const map: Record<string, string> = {};
    const fields: CustomField[] = [];

    steps.forEach((s) => {
        (s.response.custom || []).forEach((c) => {
            const cleanKey = c.key.trim();
            const cleanPath = c.path.trim();
            if (cleanKey && cleanPath) {
                // In Go: MetricType is "int" | "float" | "bytes"
                // For custom metrics map, map it to int/float/bytes
                const goType = c.type === "bytes" ? "bytes" : c.type === "float" ? "float" : "int";
                map[cleanKey] = goType;

                let pathVal: string | string[] = cleanPath;
                if (cleanPath.includes(",")) {
                    pathVal = cleanPath.split(",").map((p) => p.trim()).filter(Boolean);
                }
                fields.push({
                    key: cleanKey,
                    type: c.type,
                    path: pathVal,
                });
            }
        });
    });

    return {
        customMetricsMap: Object.keys(map).length > 0 ? map : undefined,
        customResponseFields: fields,
    };
}
