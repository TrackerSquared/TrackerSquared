// Where POST /api/definitions/preview/fetch runs a draft's steps: a tracker
// with saved credentials, or a base URL with credentials that are never stored.
export type PreviewSource =
    | { tracker_slug: string }
    | { base_url: string; credentials: { username?: string; api_key?: string } };

// One step as the tracker answered it. The run stops at the first step with an
// error, so later steps are missing rather than listed empty.
export interface PreviewFetchStep {
    name: string;
    // Absent when the request was never sent (it couldn't be built, or the
    // tracker couldn't be reached).
    status?: number;
    content_type?: string;
    // The body, when it's JSON. Otherwise it's in text.
    json?: unknown;
    text?: string;
    // What this step exported for the steps after it.
    exports?: Record<string, string>;
    error?: string;
}

// A field the extractors couldn't read, as the credentials test reports them.
// field is the extractor's own name, e.g. "bonusPoints" or "custom.monthlyUploads".
export interface PreviewWarning {
    step: string;
    field: string;
    kind: "missing" | "null" | "invalid";
    message: string;
}

// What the server saw of a tracker event: running, with when it ends, or not.
export interface PreviewEventObservation {
    state: "active" | "none";
    ends_at: string | null;
}

// POST /api/definitions/preview/process: what the server reads from one step's
// body. Keyed like the step's response fields (uploaded, bonus_points, ...);
// fields that couldn't be read are left out and listed in warnings.
export interface PreviewProcessStep {
    extracted?: Record<string, unknown> & {
        custom?: Record<string, unknown>;
        tracker_events?: Record<string, PreviewEventObservation>;
    };
    exports?: Record<string, string>;
    warnings: PreviewWarning[];
    error?: string;
}
