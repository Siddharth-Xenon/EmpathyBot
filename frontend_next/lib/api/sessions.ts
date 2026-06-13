import { fetchClient, API_BASE_URL } from './client';
import { getToken } from '../auth';
import {
    SessionCreateRequest,
    SessionResponse,
    ListSessionsResponse,
    TranscriptionResponse,
    RunFeatureResponse,
    ArtifactsResponse,
    PreSessionBriefResponse,
} from '../types/api';

export const sessionsService = {
    getAudioUrl(sessionId: string): string {
        return `${API_BASE_URL}/sessions/${sessionId}/audio`;
    },

    /**
     * The audio endpoint is authenticated, so a plain <audio src> URL won't work
     * (the browser wouldn't send the bearer token). Fetch it as an authenticated
     * blob and return an object URL the <audio> element can play. The caller is
     * responsible for revoking the URL when done.
     */
    async fetchAudioObjectUrl(sessionId: string): Promise<string> {
        const token = getToken();
        const res = await fetch(`${API_BASE_URL}/sessions/${sessionId}/audio`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            throw new Error(`Failed to load audio (${res.status})`);
        }
        const blob = await res.blob();
        return URL.createObjectURL(blob);
    },
    async createSession(data: SessionCreateRequest): Promise<SessionResponse> {
        return fetchClient<SessionResponse>('/sessions/', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    async listSessions(includeArchived: boolean = false): Promise<ListSessionsResponse> {
        const query = includeArchived ? '?include_archived=true' : '';
        return fetchClient<ListSessionsResponse>(`/sessions/${query}`, {
            method: 'GET',
        });
    },

    async archiveSession(sessionId: string): Promise<SessionResponse> {
        return fetchClient<SessionResponse>(`/sessions/${sessionId}`, {
            method: 'DELETE',
        });
    },

    async restoreSession(sessionId: string): Promise<SessionResponse> {
        return fetchClient<SessionResponse>(`/sessions/${sessionId}/restore`, {
            method: 'POST',
        });
    },

    async getSessionDetails(sessionId: string, templateId?: string): Promise<SessionResponse> {
        const query = templateId ? `?template_id=${encodeURIComponent(templateId)}` : '';
        return fetchClient<SessionResponse>(`/sessions/${sessionId}${query}`, {
            method: 'GET',
        });
    },

    async getSessionTranscript(sessionId: string): Promise<TranscriptionResponse> {
        return fetchClient<TranscriptionResponse>(`/sessions/${sessionId}/transcript`, {
            method: 'GET',
        });
    },

    async updateTranscriptSegment(
        sessionId: string, segmentId: string, text: string
    ): Promise<{ status: string }> {
        return fetchClient<{ status: string }>(
            `/sessions/${sessionId}/transcript/segments/${encodeURIComponent(segmentId)}`,
            { method: 'PATCH', body: JSON.stringify({ text }) }
        );
    },

    async runFeature(sessionId: string, feature: 'analysis' | 'summary' | 'documentation', templateId?: string): Promise<RunFeatureResponse> {
        let query = `?feature=${encodeURIComponent(feature)}`;
        if (templateId) {
            query += `&template_id=${encodeURIComponent(templateId)}`;
        }

        return fetchClient<RunFeatureResponse>(`/sessions/${sessionId}/run-feature${query}`, {
            method: 'POST',
        });
    },

    async getArtifacts(sessionId: string, artifactType?: 'analysis' | 'summary' | 'documentation'): Promise<ArtifactsResponse> {
        const query = artifactType ? `?artifact_type=${encodeURIComponent(artifactType)}` : '';
        return fetchClient<ArtifactsResponse>(`/sessions/${sessionId}/artifacts${query}`, {
            method: 'GET',
        });
    },

    async updateSessionNotes(sessionId: string, notes: string | null): Promise<{ status: string }> {
        return fetchClient<{ status: string }>(`/sessions/${sessionId}/notes`, {
            method: 'PATCH',
            body: JSON.stringify({ notes }),
        });
    },
};
