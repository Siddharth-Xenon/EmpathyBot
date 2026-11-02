import { fetchClient, fetchClientOrNull, API_BASE_URL } from './client';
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
    PreSessionBriefResponse,
    CaseConceptualization,
    CaseConceptualizationResponse,
    GenerateConceptualizationResponse,
    ApplyRevisionsResponse,
    ConceptualizationVersionsResponse,
    ProposedRevision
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

    async getConceptualization(clientId: string): Promise<CaseConceptualizationResponse | null> {
        return fetchClientOrNull<CaseConceptualizationResponse>(`/clients/${clientId}/conceptualization`);
    },

    async generateConceptualization(clientId: string, force: boolean = false): Promise<GenerateConceptualizationResponse | null> {
        // POST may return a fresh `conceptualization` (no current version / force)
        // OR a set of `revisions` when refreshing an existing one (slice 07).
        const query = force ? '?force=true' : '';
        return fetchClientOrNull<GenerateConceptualizationResponse>(`/clients/${clientId}/conceptualization${query}`, {
            method: 'POST',
        });
    },

    async applyRevisions(clientId: string, revisions: ProposedRevision[]): Promise<ApplyRevisionsResponse> {
        // Accepted/rejected revisions: accepted ones merge into a NEW version (slice 08).
        return fetchClient<ApplyRevisionsResponse>(`/clients/${clientId}/conceptualization/revisions`, {
            method: 'POST',
            body: JSON.stringify({ revisions }),
        });
    },

    async patchConceptualization(clientId: string, conceptualization: CaseConceptualization): Promise<CaseConceptualizationResponse> {
        // Therapist edits to the current version; flips status to therapist_reviewed (slice 05).
        return fetchClient<CaseConceptualizationResponse>(`/clients/${clientId}/conceptualization`, {
            method: 'PATCH',
            body: JSON.stringify({ conceptualization }),
        });
    },

    async getConceptualizationVersions(clientId: string): Promise<ConceptualizationVersionsResponse> {
        // Version history, newest-first (slice 08).
        return fetchClient<ConceptualizationVersionsResponse>(`/clients/${clientId}/conceptualization/versions`, {
            method: 'GET',
        });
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
