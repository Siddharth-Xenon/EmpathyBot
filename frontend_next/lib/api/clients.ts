import { fetchClient, API_BASE_URL } from './client';
import {
    Client,
    ClientCreateRequest,
    ClientUpdateRequest,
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

    async fetchClientSessions(clientId: string): Promise<Session[]> {
        return fetchClient<Session[]>(`/clients/${clientId}/sessions`, {
            method: 'GET',
        });
    },

    async getPreSessionBrief(clientId: string, regenerate: boolean = false): Promise<PreSessionBriefResponse | null> {
        const query = regenerate ? '?regenerate=true' : '';
        const res = await fetch(`${API_BASE_URL}/clients/${clientId}/pre-session-brief${query}`);
        if (res.status === 204) return null;
        if (!res.ok) return null;
        return res.json();
    }
};
