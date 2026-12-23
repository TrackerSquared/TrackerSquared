import type { TrackerEventKind } from "./trackerEvents"

export type QueryRange = "" | "1h" | "6h" | "1d" | "24h" | "1w" | "7d" | "1m" | "1M" | "30d" | "all"
export type Resolution = "" | "auto" | QueryRange
export type Platform = string

export type StandardMetricKey =
    | "upload"
    | "download"
    | "bonus_points"
    | "seeding"
    | "seedsize"
    | "uploads"
    | "snatched"
    | "tokens"
    | "required_ratio"
    | "average_seedtime"
export type DerivedMetricKey = "ratio" | "buffer"
export type MetricKey = StandardMetricKey | DerivedMetricKey

export type ToDTO<T> = {
    [K in keyof T]: T[K] extends Date | null
    ? (T[K] extends null ? null : string)
    : T[K] extends (infer U)[]
    ? ToDTO<U>[]
    : T[K] extends object | null
    ? (T[K] extends null ? null : ToDTO<NonNullable<T[K]>>)
    : T[K];
};

// User Groups, Progression & Milestones

export interface Requirements {
    upload?: number;
    download?: number;
    seedsize?: number;
    ratio?: number;
    max_ratio?: number;
    account_age?: number; // duration in seconds
    average_seedtime?: number; // duration in seconds
    uploads?: number;
    bonus_points?: number;
    seeding?: number;
    snatched?: number;
    user_group?: string;
    custom?: Record<string, unknown>;
    any_of?: Requirements[];
    all_of?: Requirements[];
}

export interface Unlock {
    type: string;
    count?: number;
    one_time?: boolean;
}

export interface UserGroup {
    id?: string;
    name: string;
    tier: number;
    type?: string;
    note?: string;
    track?: string;
    requirements?: Requirements;
    demotion?: Requirements;
    unlocks?: Unlock[];
}

export interface Milestone {
    id?: string;
    name: string;
    requirements: Requirements;
    unlocks?: Unlock[];
}

export type GroupEventType = "initial" | "promotion" | "demotion";

export interface GroupEvent {
    id: number;
    tracker_slug: string;
    from_group?: string | null;
    to_group: string;
    event_type: GroupEventType;
    timestamp: Date;
}

// What is still needed for a group or milestone: each unmet requirement and
// how far short it is. A met requirement is left out.
export interface GroupProgression extends UserGroup {
    remaining: Requirements;
    is_met: boolean;
    failed_to_check?: string[];
}

export interface MilestoneProgression extends Milestone {
    remaining: Requirements;
    is_met: boolean;
    failed_to_check?: string[];
}

export type TargetType = "user_group" | "milestone" | "unlock" | "metric";

export interface Target {
    id: number;
    tracker_slug: string;
    target_type: TargetType;
    target_ref: string;
    operator?: string;
    target_value?: string;
    is_completed: boolean;
    achieved_at?: Date | null;
    created_at: Date;
}

export interface TargetProgression extends Target {
    group_progression?: GroupProgression[];
    milestone_progression?: MilestoneProgression[];
}

export interface CreateTargetInput {
    target_type: TargetType;
    target_ref: string;
    operator?: string;
    target_value?: string;
}

// Tracker

// How the account on a tracker was got. Null when not set.
export type JoinMethod = "invite" | "recruitment" | "interview" | "open_signup" | "other";

export interface TrackerJoin {
    method: JoinMethod | null;
    // The tracker the invite or recruitment came through, by slug. It needn't
    // be one of the user's trackers (e.g. one that has closed). Only set for
    // invite and recruitment.
    from: string | null;
    note: string | null;
}

export interface Tracker {
    name: string;
    url: string;
    // The tracker's identifier everywhere: unique, lowercase, URL-safe and permanent.
    // Always the slug of the tracker's definition.
    slug: string;
    platform?: string;
    join_date: Date | null;
    join: TrackerJoin;
    current_user_group_id?: number;
    is_active: boolean;
    last_sync: Date;
    // When the tracker was added to TrackerSquared.
    created_at: Date;
    last_group_event?: GroupEvent | null;
    definition?: Definition;
    // The unlock types the current group gives, counting lower groups on its
    // track, e.g. "freeleech". Worked out by the server.
    active_unlocks: string[];
}

export type TrackerDTO = ToDTO<Tracker>

// Definitions

export interface BonusTier {
    points: number;
    value: number;
}

export interface BonusLimits {
    ratio_above?: number;
    upload_above?: number;
    max_buffer?: number;
}

export interface BonusConversionTarget {
    note?: string;
    limits?: BonusLimits;
    tiers?: BonusTier[];
}

export interface BonusConversion {
    upload?: BonusConversionTarget;
    tokens?: BonusConversionTarget;
}

export interface CustomField {
    key: string;
    type: string;
    path: string | string[];
}

export interface FieldExtractor {
    path: string | string[];
}

// A time in the response. Without a format the server accepts RFC3339,
// "2006-01-02 15:04:05", a bare date or a Unix timestamp. format is a Go time
// layout, and location the IANA zone a time without an offset is read in.
export interface TimeExtractor extends FieldExtractor {
    format?: string;
    location?: string;
}

// Where a step reads one kind of tracker event. With an active flag, false
// means none and the end time isn't read; without one, a null or past end
// time means none.
export interface TrackerEventExtractor {
    // At least one of the two. Without ends_at, the end date is unknown.
    active?: FieldExtractor;
    ends_at?: TimeExtractor;
}

export interface RequestDef {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    query_params?: Record<string, string>;
    body?: string;
}

export interface ResponseDef {
    uploaded?: FieldExtractor | null;
    downloaded?: FieldExtractor | null;
    bonus_points?: FieldExtractor | null;
    user_group?: FieldExtractor | null;
    seeding?: FieldExtractor | null;
    seedsize?: FieldExtractor | null;
    uploads?: FieldExtractor | null;
    snatched?: FieldExtractor | null;
    tokens?: FieldExtractor | null;
    connectable?: FieldExtractor | null;
    required_ratio?: FieldExtractor | null;
    average_seedtime?: FieldExtractor | null;
    join_date?: FieldExtractor | null;
    custom?: CustomField[];
    tracker_events?: Partial<Record<TrackerEventKind, TrackerEventExtractor>>;
}

export interface StepDef {
    name: string;
    request: RequestDef;
    response: ResponseDef;
    exports?: Record<string, string>;
}

// A custom metric the definition declares. Name and icon are optional for now:
// without them the key is turned into a label and the sparkles icon is used.
export interface CustomMetricDef {
    type: string;
    name?: string;
    // A Heroicons outline icon name, see utils/metricIcons.
    icon?: string;
}

export interface Definition {
    slug: string;
    name: string;
    // Display-only short name (e.g. "HDT"); not unique.
    abbr?: string;
    platform?: string;
    default_urls?: string[];
    metrics?: string[];
    custom_metrics?: Record<string, CustomMetricDef>;
    bonus_conversion?: BonusConversion;
    // The ratio the site works buffer out against: upload / buffer_ratio - download.
    // Missing means buffer is worked out at 1.0.
    buffer_ratio?: number;
    user_groups?: UserGroup[];
    milestones?: Milestone[];
    steps?: StepDef[];
    actions?: TrackerAction[];
}

export type DefinitionDTO = Definition

// Actions

export interface TrackerAction {
    id: string;
    name: string;
    description?: string;
    request?: RequestDef;
}

export type TrackerActionDTO = TrackerAction

// DataPoints

export interface Stats {
    upload: number | null;
    download: number | null;
    bonus_points: number | null;
    seeding: number | null;
    seedsize?: number | null;
    uploads?: number | null;
    snatched?: number | null;
    tokens?: number | null;
    required_ratio?: number | null;
    average_seedtime?: number | null;
}

export interface TrackerDataPoint extends Stats {
    tracker_slug: string;
    timestamp: Date;
    source: DataPointSource;
}

export type TrackerDataPointDTO = ToDTO<TrackerDataPoint>

export interface TrackerStats {
    duration?: number;
    range?: string;
    start: Date;
    end: Date;
    current: Stats;
    previous: Stats;
    delta: Stats;
}

export type TrackerStatsDTO = ToDTO<TrackerStats>

export interface TrackerWithStats {
    tracker: Tracker
    stats: TrackerStats | null
    custom_metrics?: Record<string, unknown>
    sources: Source[]
}

// The server may send `sources: null` when no source is enabled; the parser normalises it to [].
export type TrackerWithStatsDTO = Omit<ToDTO<TrackerWithStats>, "sources"> & {
    sources: SourceDTO[] | null
}

// Sources

// DataSource is a source that can be enabled, synced or filtered on.
export type DataSource = "api" | "qui" | "userscript"
// DataPointSource also covers points merged by the server, which only appear in read results.
export type DataPointSource = DataSource | "aggregated"
export type SourceStatus = "ok" | "stale" | "error" | "new"

export interface Source {
    source: DataSource;
    frequency: number; // seconds
    status: SourceStatus;
    last_sync: Date | null; // null when the source has never produced data
}

export type SourceDTO = Omit<Source, "last_sync"> & { last_sync?: string }

// Credentials

export interface Credentials {
    tracker_slug: string;
    username?: string
    password?: string
    api_key?: string
    cookies?: string
}

// API Query / Parameters

export interface GetDataRequest {
    from?: Date;
    to?: Date;
    resolution?: Resolution;
    limit?: number;
    source?: DataSource;
}

export interface CreateTrackerInput {
    name: string;
    url: string;
    slug: string;
    join_date?: Date | string | null;
    is_active: boolean;
    join?: TrackerJoin;
}

export interface UpdateTrackerInput {
    name?: string;
    url?: string;
    join_date?: Date | string;
    current_user_group_id?: number;
    is_active?: boolean;
    // Replaces all three fields; { method: null, from: null, note: null } clears it.
    join?: TrackerJoin;
}

export type UpdateCredentialsInput = Omit<Credentials, "tracker_slug">

export type CredentialTestFailureReason = "rejected" | "invalid" | "unreachable" | "not_found" | "error"

// A mapped field the tracker response didn't provide. "missing": the path isn't
// in the response; "null": present but empty; "invalid": present but unparseable.
export type ResponseWarningKind = "missing" | "null" | "invalid"

export interface ResponseWarning {
    step: string;
    field: string;
    kind: ResponseWarningKind;
    message: string;
}

export type CredentialTestResult =
    | { ok: true; warnings: ResponseWarning[] }
    | { ok: false; reason: CredentialTestFailureReason; message: string }


