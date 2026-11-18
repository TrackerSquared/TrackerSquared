// GET /api/auth/keys: one key. The key itself is never listed; only its prefix.
export interface ApiKey {
    id: number;
    name: string;
    // The first 10 characters of the key, e.g. "t2_ab12cd3".
    prefix: string;
    scopes: string[];
    // Set only on keys made for a userscript install.
    tracker_slug?: string;
    // The raw User-Agent of the browser that made the key (userscript keys).
    device?: string;
    created_at: string;
    last_used: string | null;
    used_count: number;
}

// POST /api/auth/keys and /api/auth/keys/userscripts. The only time the
// plaintext key is ever returned.
export interface CreatedApiKey {
    id: number;
    key: string;
}
