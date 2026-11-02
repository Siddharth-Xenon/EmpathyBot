import { fetchClient } from './client';
import {
    TranscribeResponse,
    Transcription,
    TranscriptionStatusResponse,
    UploadAudioResponse,
} from '../types/api';

/** How often to poll a pending transcription job. */
const POLL_INTERVAL_MS = 5000;
/**
 * Give up polling after 20 minutes — the Sarvam batch job itself times out
 * server-side after 15 minutes, so anything beyond this is a lost job.
 */
const POLL_TIMEOUT_MS = 20 * 60 * 1000;
/** Tolerate a few transient network failures between polls before giving up. */
const MAX_CONSECUTIVE_POLL_ERRORS = 5;

export class TranscriptionFailedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'TranscriptionFailedError';
    }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
     * Upload an audio file and start background transcription for a session.
     * Returns 202 immediately with the transcription_id; use
     * waitForTranscription() to poll until the job finishes.
     */
    async uploadSessionAudio(sessionId: string, file: File): Promise<UploadAudioResponse> {
        const formData = new FormData();
        formData.append('file', file);

        return fetchClient<UploadAudioResponse>(`/sessions/${sessionId}/upload-audio`, {
            method: 'POST',
            body: formData,
        });
    },

    /**
     * Retry a failed transcription without re-uploading the audio.
     */
    async retryTranscription(
        sessionId: string,
        transcriptionId: string
    ): Promise<{ status: string }> {
        return fetchClient<{ status: string }>(
            `/sessions/${sessionId}/transcriptions/${transcriptionId}/retry`,
            { method: 'POST' }
        );
    },

    /**
     * Fetch the current state of a background transcription job.
     */
    async getTranscriptionStatus(sessionId: string, transcriptionId: string): Promise<Transcription> {
        const res = await fetchClient<TranscriptionStatusResponse>(
            `/sessions/${sessionId}/transcriptions/${transcriptionId}`
        );
        return res.transcription;
    },

    /**
     * Poll a transcription job until it reaches a terminal state.
     * Resolves with the completed transcription; throws
     * TranscriptionFailedError if the job failed or timed out.
     */
    async waitForTranscription(sessionId: string, transcriptionId: string): Promise<Transcription> {
        const deadline = Date.now() + POLL_TIMEOUT_MS;
        let consecutiveErrors = 0;

        while (Date.now() < deadline) {
            await sleep(POLL_INTERVAL_MS);
            let transcription: Transcription;
            try {
                transcription = await this.getTranscriptionStatus(sessionId, transcriptionId);
                consecutiveErrors = 0;
            } catch (e) {
                consecutiveErrors += 1;
                if (consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) throw e;
                continue;
            }

            if (transcription.status === 'completed') {
                return transcription;
            }
            if (transcription.status === 'failed') {
                throw new TranscriptionFailedError(
                    transcription.error || 'Transcription failed. Please try uploading again.'
                );
            }
        }

        throw new TranscriptionFailedError(
            'Transcription is taking longer than expected. Please refresh the page to check its status.'
        );
    },
};
