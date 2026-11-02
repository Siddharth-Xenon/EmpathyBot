import { clearAuth, getToken } from '../auth';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api';

class APIError extends Error {
    status: number;
    data?: any;

    constructor(message: string, status: number, data?: any) {
        super(message);
        this.name = 'APIError';
        this.status = status;
        this.data = data;
    }
}

async function fetchResponse(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const url = `${API_BASE_URL}${endpoint}`;

    const defaultHeaders: HeadersInit = {
        'Content-Type': 'application/json',
    };

    // If body is FormData, don't set Content-Type header so the browser sets
    // the correct multipart/form-data boundary automatically.
    if (options.body instanceof FormData) {
        delete (defaultHeaders as Record<string, string>)['Content-Type'];
    }

    // Attach the JWT bearer token when present.
    const token = getToken();
    const authHeaders: Record<string, string> = token
        ? { Authorization: `Bearer ${token}` }
        : {};

    const response = await fetch(url, {
        ...options,
        headers: {
            ...defaultHeaders,
            ...authHeaders,
            ...options.headers,
        },
    });

    if (!response.ok) {
        // 401 = missing/expired/invalid session. Clear it and bounce to login,
        // unless we're already on an auth page (where a 401 is an expected
        // "wrong credentials" response we want to surface inline).
        if (response.status === 401 && typeof window !== 'undefined') {
            const path = window.location.pathname;
            if (path !== '/login' && path !== '/register') {
                clearAuth();
                window.location.href = '/login';
            }
        }

        let errorData;
        try {
            errorData = await response.json();
        } catch (e) {
            errorData = { message: response.statusText };
        }

        if (response.status === 502) {
            throw new APIError('LLM Provider Error: Bad Gateway from Backend.', response.status, errorData);
        }

        throw new APIError(
            errorData.detail || errorData.message || 'An API error occurred',
            response.status,
            errorData
        );
    }

    return response;
}

export async function fetchClient<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    return (await fetchResponse(endpoint, options)).json() as Promise<T>;
}

export async function fetchClientOrNull<T>(endpoint: string, options: RequestInit = {}): Promise<T | null> {
    const response = await fetchResponse(endpoint, options);
    return response.status === 204 ? null : response.json() as Promise<T>;
}
