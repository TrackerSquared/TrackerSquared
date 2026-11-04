import axios, { type AxiosError, isAxiosError, type AxiosResponse, type AxiosRequestConfig } from "axios";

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

const inFlightGets = new Map<string, Promise<unknown>>();

const originalGet = apiClient.get.bind(apiClient);
apiClient.get = function <T = unknown, R = AxiosResponse<T>, D = unknown>(
    url: string,
    config?: AxiosRequestConfig<D>
): Promise<R> {
    const key = `GET:${url}:${JSON.stringify(config?.params || {})}`;
    const existing = inFlightGets.get(key);
    if (existing) {
        return existing as Promise<R>;
    }
    const promise = (originalGet(url, config) as Promise<R>).finally(() => {
        inFlightGets.delete(key);
    });
    inFlightGets.set(key, promise);
    return promise;
} as typeof apiClient.get;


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
