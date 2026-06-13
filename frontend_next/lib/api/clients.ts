import { fetchClient, API_BASE_URL } from './client';
import { getToken } from '../auth';
import {
    Client,
    ClientCreateRequest,
    ClientUpdateRequest,
    ClientChatMessage,
    ClientChatResponse,
    ClientMemory,
    ClientMemorySearchResult,
    Session,
    PreSessionBriefResponse
} from '../types/api';

export const clientsService = {
    async fetchClients(): Promise<Client[]> {
        return fetchClient<Client[]>('/clients/', {
            method: 'GET',
        });
    },

    async searchClients(query: string): Promise<Client[]> {
        const searchParams = new URLSearchParams({ q: query });
        return fetchClient<Client[]>(`/clients/search?${searchParams.toString()}`, {
            method: 'GET',
        });
    },

    async fetchClientDetails(clientId: string): Promise<Client> {
        return fetchClient<Client>(`/clients/${clientId}`, {
            method: 'GET',
        });
    },

    async createClient(data: ClientCreateRequest): Promise<Client> {
        return fetchClient<Client>('/clients/', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    async updateClient(clientId: string, data: ClientUpdateRequest): Promise<Client> {
        return fetchClient<Client>(`/clients/${clientId}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    async deleteClient(clientId: string): Promise<Client> {
        return fetchClient<Client>(`/clients/${clientId}`, {
            method: 'DELETE',
        });
    },

    async fetchClientSessions(clientId: string, includeArchived: boolean = false): Promise<Session[]> {
        const query = includeArchived ? '?include_archived=true' : '';
        return fetchClient<Session[]>(`/clients/${clientId}/sessions${query}`, {
            method: 'GET',
        });
    },

    async getPreSessionBrief(clientId: string, regenerate: boolean = false): Promise<PreSessionBriefResponse | null> {
        const query = regenerate ? '?regenerate=true' : '';
        const token = getToken();
        const res = await fetch(`${API_BASE_URL}/clients/${clientId}/pre-session-brief${query}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.status === 204) return null;
        if (!res.ok) return null;
        return res.json();
    },

    async chatAboutClient(clientId: string, messages: ClientChatMessage[]): Promise<ClientChatResponse> {
        return fetchClient<ClientChatResponse>(`/clients/${clientId}/chat`, {
            method: 'POST',
            body: JSON.stringify({ messages }),
        });
    },

    async fetchClientMemories(clientId: string, page: number = 1, pageSize: number = 50): Promise<ClientMemory[]> {
        const searchParams = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
        return fetchClient<ClientMemory[]>(`/clients/${clientId}/memories?${searchParams.toString()}`, {
            method: 'GET',
        });
    },

    async searchClientMemories(clientId: string, query: string, limit: number = 20): Promise<ClientMemorySearchResult[]> {
        const searchParams = new URLSearchParams({ q: query, limit: String(limit) });
        return fetchClient<ClientMemorySearchResult[]>(`/clients/${clientId}/memories/search?${searchParams.toString()}`, {
            method: 'GET',
        });
    },

    async updateClientMemory(clientId: string, memoryId: string, text: string): Promise<void> {
        await fetchClient(`/clients/${clientId}/memories/${memoryId}`, {
            method: 'PUT',
            body: JSON.stringify({ text }),
        });
    },

    async deleteClientMemory(clientId: string, memoryId: string): Promise<void> {
        await fetchClient(`/clients/${clientId}/memories/${memoryId}`, {
            method: 'DELETE',
        });
    },

    async deleteAllClientMemories(clientId: string): Promise<void> {
        await fetchClient(`/clients/${clientId}/memories`, {
            method: 'DELETE',
        });
    }
};
