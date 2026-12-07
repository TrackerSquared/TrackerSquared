import axios, { type AxiosError, isAxiosError } from "axios";

export { isAxiosError };

/**
 * Centralized Axios client for all API interactions in Tracker².
 */
export const apiClient = axios.create({
    baseURL: "/api",
    timeout: 30000,
    headers: {
        "Content-Type": "application/json",
    },
});

// The server replies with JSON ({error} or {message}) from some handlers and
// plain text from http.Error in others, so read both.
export function messageFromBody(data: unknown): string | undefined {
    if (typeof data === "string") return data.trim() || undefined;
    if (data && typeof data === "object") {
        const body = data as { error?: string; message?: string };
        return body.error || body.message || undefined;
    }
    return undefined;
}

// What to do when the session has ended. authState.ts sets this, so this file
// doesn't depend on React or the query cache.
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
    unauthorizedHandler = handler;
}

// Reports a 401 from outside axios, such as a raw fetch.
export function signalUnauthorized(): void {
    unauthorizedHandler?.();
}

// A 401 from the login endpoint means wrong credentials, which the form shows.
// From anywhere else it means there's no valid session.
function endsSession(error: AxiosError): boolean {
    return error.response?.status === 401 && error.config?.url !== "/auth/login";
}

/**
 * Global response interceptor for unified error formatting, and for sending
 * the app to the sign-in screen when the session has ended.
 */
apiClient.interceptors.response.use(
    (response) => response,
    (error: AxiosError) => {
        if (endsSession(error)) signalUnauthorized();

        const errorMsg =
            messageFromBody(error.response?.data) ||
            error.message ||
            "An unexpected network error occurred";

        // Enrich the error object with standardized message
        error.message = errorMsg;
        return Promise.reject(error);
    }
);

export function isNotFoundError(err: unknown): boolean {
    return isAxiosError(err) && err.response?.status === 404;
}

export function isUnauthorizedError(err: unknown): boolean {
    return isAxiosError(err) && err.response?.status === 401;
}

// The client's default: one retry, but not for a 401, since the session has
// ended and asking again gets the same answer.
export function retryUnlessUnauthorized(failureCount: number, err: Error): boolean {
    return failureCount < 1 && !isUnauthorizedError(err);
}

// The client's default, minus a 404 as well: asking again won't find it.
export function retryUnlessNotFound(failureCount: number, err: Error): boolean {
    return retryUnlessUnauthorized(failureCount, err) && !isNotFoundError(err);
}

export function getApiErrorMessage(err: unknown, fallback = "An unexpected error occurred"): string {
    if (axios.isAxiosError(err)) {
        return messageFromBody(err.response?.data) || err.message || fallback;
    }
    if (err instanceof Error) {
        return err.message;
    }
    return fallback;
}

export default apiClient;
