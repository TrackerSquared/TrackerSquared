import apiClient from "./client.ts";
import type { AuthStatus, AuthUser } from "../types/auth.ts";

// Every auth endpoint answers success with 204 and no body, except status and
// me. The session itself is an HttpOnly cookie the browser handles, so nothing
// here sees or stores a token.

export async function getAuthStatus(): Promise<AuthStatus> {
    const { data } = await apiClient.get<AuthStatus>("/auth/status");
    return data;
}

export async function getMe(): Promise<AuthUser> {
    const { data } = await apiClient.get<AuthUser>("/auth/me");
    return data;
}

// 401 means wrong username or password, 429 too many attempts.
export async function login(username: string, password: string): Promise<void> {
    await apiClient.post("/auth/login", { username, password });
}

export async function logout(): Promise<void> {
    await apiClient.post("/auth/logout");
}

// First-run setup. 409 once a user exists. It doesn't sign in, so call login after.
export async function createUser(username: string, password: string): Promise<void> {
    await apiClient.post("/auth/users", { username, password });
}

// The server replaces the session cookie and signs out every other session.
// A wrong current password is 400, not 401, so it doesn't end this session.
export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
    await apiClient.post("/auth/password", { old_password: oldPassword, new_password: newPassword });
}
