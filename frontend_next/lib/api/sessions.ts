import { fetchClient } from './client';
import {
    SessionCreateRequest,
    SessionResponse,
    ListSessionsResponse,
    TranscriptionFeatureResponse,
    RunFeatureResponse,
    ArtifactsResponse
} from '../types/api';

export const sessionsService = {
    /**
     * Create a new therapy session record
     */
    async createSession(data: SessionCreateRequest): Promise<SessionResponse> {
        return fetchClient<SessionResponse>('/sessions/', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    /**
     * List the 50 most recent therapy sessions
     */
    async listSessions(): Promise<ListSessionsResponse> {
        return fetchClient<ListSessionsResponse>('/sessions/', {
            method: 'GET',
        });
    },

    /**
     * Retrieve full details of a specific therapy session
     * @param templateId Optional template ID to use for Documentation feature
     */
    async getSessionDetails(sessionId: string, templateId?: string): Promise<SessionResponse> {
        const query = templateId ? `?template_id=${encodeURIComponent(templateId)}` : '';
        return fetchClient<SessionResponse>(`/sessions/${sessionId}${query}`, {
            method: 'GET',
        });
    },

    /**
     * Get the completed transcription for a session
     */
    async getSessionTranscript(sessionId: string): Promise<TranscriptionFeatureResponse> {
        return fetchClient<TranscriptionFeatureResponse>(`/sessions/${sessionId}/transcript`, {
            method: 'GET',
        });
    },

    /**
     * Run AI analysis across a session's completed transcript
     */
    async runFeature(sessionId: string, feature: 'analysis' | 'summary' | 'documentation', templateId?: string): Promise<RunFeatureResponse> {
        let query = `?feature=${encodeURIComponent(feature)}`;
        if (templateId) {
            query += `&template_id=${encodeURIComponent(templateId)}`;
        }

        return fetchClient<RunFeatureResponse>(`/sessions/${sessionId}/run-feature${query}`, {
            method: 'POST',
        });
    },

    /**
     * Retrieve all AI-generated artifacts for a given session
     */
    async getArtifacts(sessionId: string, artifactType?: 'analysis' | 'summary' | 'documentation'): Promise<ArtifactsResponse> {
        const query = artifactType ? `?artifact_type=${encodeURIComponent(artifactType)}` : '';
        return fetchClient<ArtifactsResponse>(`/sessions/${sessionId}/artifacts${query}`, {
            method: 'GET',
        });
    }
};
