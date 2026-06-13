/**
 * Client-side auth token + user storage.
 *
 * The JWT access token and the current user are persisted in localStorage so
 * the session survives page reloads. All accessors are SSR-safe (they no-op on
 * the server where `window` is undefined).
 */
import type { User } from './types/api';

const TOKEN_KEY = 'empathy_token';
const USER_KEY = 'empathy_user';

export function getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(TOKEN_KEY, token);
}

export function getStoredUser(): User | null {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as User;
    } catch {
        return null;
    }
}

export function setStoredUser(user: User): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
}

export function isAuthenticated(): boolean {
    return !!getToken();
}
