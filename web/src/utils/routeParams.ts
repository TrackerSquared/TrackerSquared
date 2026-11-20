import { matchPath } from "react-router-dom";

export type RouteParams = Record<string, string | undefined>;

// matchPath on a URL's pathname, with the params decoded the way useParams
// gives them. matchPath leaves them encoded, so "Great%20Poster%20Wall"
// would otherwise be encoded a second time when it's put in an API URL.
export function matchParams(pattern: string, pathname: string): RouteParams | null {
    const match = matchPath(pattern, pathname);
    if (!match) return null;
    const params: RouteParams = {};
    for (const [key, value] of Object.entries(match.params)) {
        params[key] = value === undefined ? undefined : safeDecode(value);
    }
    return params;
}

// A malformed escape ("%E0%A4%A") stays as typed rather than throwing.
function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}
