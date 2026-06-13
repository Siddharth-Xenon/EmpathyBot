import { fetchClient } from './client';
import {
    clearAuth,
    getStoredUser,
    setStoredUser,
    setToken,
} from '../auth';
import type {
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    User,
} from '../types/api';

export const authService = {
    /** Create a new therapist account and log in. */
    async register(data: RegisterRequest): Promise<AuthResponse> {
        const res = await fetchClient<AuthResponse>('/auth/register', {
            method: 'POST',
            body: JSON.stringify(data),
        });
        setToken(res.access_token);
        setStoredUser(res.user);
        return res;
    },

    /** Authenticate with email + password and persist the session. */
    async login(data: LoginRequest): Promise<AuthResponse> {
        const res = await fetchClient<AuthResponse>('/auth/login', {
            method: 'POST',
            body: JSON.stringify(data),
        });
        setToken(res.access_token);
        setStoredUser(res.user);
        return res;
    },

    /** Fetch the currently authenticated user from the backend. */
    async me(): Promise<User> {
        return fetchClient<User>('/auth/me', { method: 'GET' });
    },

    /** Clear the session and return to the login page. */
    logout(): void {
        clearAuth();
        if (typeof window !== 'undefined') {
            window.location.href = '/login';
        }
    },

    /** The cached current user (from localStorage), if any. */
    currentUser(): User | null {
        return getStoredUser();
    },
};
