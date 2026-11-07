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
function messageFromBody(data: unknown): string | undefined {
    if (typeof data === "string") return data.trim() || undefined;
    if (data && typeof data === "object") {
        const body = data as { error?: string; message?: string };
        return body.error || body.message || undefined;
    }
    return undefined;
}

/**
 * Global response interceptor for unified error formatting.
 */
apiClient.interceptors.response.use(
    (response) => response,
    (error: AxiosError) => {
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

// The client's default (one retry), minus a 404: asking again won't find it.
export function retryUnlessNotFound(failureCount: number, err: Error): boolean {
    return failureCount < 1 && !isNotFoundError(err);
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
