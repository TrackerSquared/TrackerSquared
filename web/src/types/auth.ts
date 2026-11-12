// GET /api/auth/status. Public, so the sign-in screen can ask before a session exists.
export interface AuthStatus {
    // True until the first user is created; the gate then shows setup instead of login.
    setup_required: boolean;
}

// GET /api/auth/me: the signed-in user.
export interface AuthUser {
    id: number;
    username: string;
    created_at: string;
    updated_at: string;
}
