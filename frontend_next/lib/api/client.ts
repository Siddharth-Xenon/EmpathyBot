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

export async function fetchClient<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${API_BASE_URL}${endpoint}`;

    const defaultHeaders: HeadersInit = {
        'Content-Type': 'application/json',
    };

    // If body is FormData, don't set Content-Type header so the browser sets
    // the correct multipart/form-data boundary automatically.
    if (options.body instanceof FormData) {
        delete (defaultHeaders as Record<string, string>)['Content-Type'];
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            ...defaultHeaders,
            ...options.headers,
        },
    });

    if (!response.ok) {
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

    return response.json() as Promise<T>;
}
