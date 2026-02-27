import { fetchClient } from './client';
import { TranscribeResponse, UploadAudioResponse } from '../types/api';

export const transcribeService = {
    /**
     * Upload an audio file for quick generic transcription (no session binding)
     */
    async transcribeAudio(file: File): Promise<TranscribeResponse> {
        const formData = new FormData();
        formData.append('file', file);

        return fetchClient<TranscribeResponse>('/transcribe/', {
            method: 'POST',
            body: formData,
        });
    },

    /**
     * Upload an audio file to auto-transcribe it and attach it to a specific session
     */
    async uploadSessionAudio(sessionId: string, file: File): Promise<UploadAudioResponse> {
        const formData = new FormData();
        formData.append('file', file);

        return fetchClient<UploadAudioResponse>(`/sessions/${sessionId}/upload-audio`, {
            method: 'POST',
            body: formData,
        });
    }
};
