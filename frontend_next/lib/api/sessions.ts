import { fetchClient, API_BASE_URL } from './client';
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
    async createSession(data: SessionCreateRequest): Promise<SessionResponse> {
        return fetchClient<SessionResponse>('/sessions/', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    async listSessions(): Promise<ListSessionsResponse> {
        return fetchClient<ListSessionsResponse>('/sessions/', {
            method: 'GET',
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

    async getPreSessionBrief(sessionId: string, regenerate: boolean = false): Promise<PreSessionBriefResponse | null> {
        const query = regenerate ? '?regenerate=true' : '';
        const res = await fetch(`${API_BASE_URL}/sessions/${sessionId}/pre-session-brief${query}`);
        if (res.status === 204) return null;
        if (!res.ok) return null;
        return res.json();
    },
};
