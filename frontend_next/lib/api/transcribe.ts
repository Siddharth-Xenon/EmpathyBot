import { fetchClient } from './client';
import {
    AudioUploadUrlRequest,
    AudioUploadUrlResponse,
    FinalizeUploadResponse,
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

/**
 * Raised when the backend reports that direct-to-GCS uploads are disabled
 * (HTTP 501). Callers should fall back to the multipart upload endpoint.
 */
export class DirectUploadUnavailableError extends Error {
    status: number;

    constructor(message = 'Direct audio uploads are unavailable') {
        super(message);
        this.name = 'DirectUploadUnavailableError';
        this.status = 501;
    }
}

/**
 * Reduce a MIME type to the value the backend signs the upload URL with.
 * Browsers report recorded audio as e.g. "audio/webm;codecs=opus", but the
 * backend only accepts the base type, and the signed URL's Content-Type must
 * match the PUT header exactly.
 */
function normalizeAudioContentType(file: File): string {
    return (file.type || '').split(';')[0].trim().toLowerCase();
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
     *
     * Tries the direct-to-GCS path first (signed PUT URL, then finalize). If
     * the backend has direct uploads disabled (501), falls back to the legacy
     * multipart endpoint. `onProgress` receives upload percentages (0-100)
     * during the direct PUT; the multipart fallback cannot report progress.
     *
     * Returns 202 immediately with the transcription_id; use
     * waitForTranscription() to poll until the job finishes.
     */
    async uploadSessionAudio(
        sessionId: string,
        file: File,
        onProgress?: (percent: number) => void
    ): Promise<UploadAudioResponse> {
        const contentType = normalizeAudioContentType(file);
        if (!contentType) {
            // Without a MIME type GCS cannot sign a usable upload URL.
            return this.uploadSessionAudioMultipart(sessionId, file);
        }
        // The signed URL carries the base content type; PUT the same file
        // metadata so GCS's signature check matches.
        const uploadFile =
            contentType === file.type
                ? file
                : new File([file], file.name, { type: contentType });

        try {
            const { upload_url, transcription_id, gs_uri } =
                await this.createAudioUploadUrl(sessionId, uploadFile);
            await this.putFileToGcs(upload_url, uploadFile, onProgress);
            const done = await this.finalizeAudioUpload(sessionId, transcription_id);
            return {
                status: 'accepted',
                session_id: sessionId,
                transcription_id,
                audio_path: gs_uri,
                provider: done.provider,
                transcription_status: done.transcription_status,
            };
        } catch (e) {
            if (e instanceof DirectUploadUnavailableError) {
                return this.uploadSessionAudioMultipart(sessionId, file);
            }
            throw e;
        }
    },

    /**
     * Upload an audio file through the backend (multipart/form-data).
     * Used when direct-to-GCS uploads are disabled.
     */
    async uploadSessionAudioMultipart(
        sessionId: string,
        file: File
    ): Promise<UploadAudioResponse> {
        const formData = new FormData();
        formData.append('file', file);

        return fetchClient<UploadAudioResponse>(`/sessions/${sessionId}/upload-audio`, {
            method: 'POST',
            body: formData,
        });
    },

    /**
     * Ask the backend for a short-lived signed GCS PUT URL plus a pending
     * transcription record. Throws DirectUploadUnavailableError on HTTP 501.
     */
    async createAudioUploadUrl(
        sessionId: string,
        file: File
    ): Promise<AudioUploadUrlResponse> {
        const request: AudioUploadUrlRequest = {
            filename: file.name,
            content_type: normalizeAudioContentType(file),
            size_bytes: file.size,
        };

        try {
            return await fetchClient<AudioUploadUrlResponse>(
                `/sessions/${sessionId}/audio-upload-url`,
                { method: 'POST', body: JSON.stringify(request) }
            );
        } catch (e: any) {
            if (e?.status === 501) {
                throw new DirectUploadUnavailableError();
            }
            throw e;
        }
    },

    /**
     * PUT the audio file straight to GCS using the signed URL.
     *
     * Both headers are baked into the V4 signature: Content-Type must equal
     * the declared content type, and x-goog-content-length-range must match
     * the declared file size (0,<size>). A mismatch makes GCS reject the
     * upload with 403.
     */
    async putFileToGcs(
        uploadUrl: string,
        file: File,
        onProgress?: (percent: number) => void
    ): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', uploadUrl);
            xhr.setRequestHeader('Content-Type', file.type);
            xhr.setRequestHeader('x-goog-content-length-range', `0,${file.size}`);

            if (onProgress && xhr.upload) {
                xhr.upload.onprogress = (event) => {
                    if (event.lengthComputable && event.total > 0) {
                        onProgress(Math.round((event.loaded / event.total) * 100));
                    }
                };
            }

            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve();
                } else {
                    reject(new Error(`Audio upload failed with status ${xhr.status}`));
                }
            };
            xhr.onerror = () =>
                reject(new Error('Audio upload failed due to a network error'));
            xhr.onabort = () => reject(new Error('Audio upload was cancelled'));

            xhr.send(file);
        });
    },

    /**
     * Verify the directly uploaded object and queue its transcription.
     */
    async finalizeAudioUpload(
        sessionId: string,
        transcriptionId: string
    ): Promise<FinalizeUploadResponse> {
        return fetchClient<FinalizeUploadResponse>(
            `/sessions/${sessionId}/transcriptions/${transcriptionId}/finalize`,
            { method: 'POST' }
        );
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
