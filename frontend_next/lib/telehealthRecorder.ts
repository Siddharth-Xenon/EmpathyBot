/**
 * Records a telehealth therapy session by mixing the therapist's microphone
 * with the audio of a Chrome tab the therapist selects (typically Google Meet
 * or Zoom running in another tab). The two streams are merged via the Web
 * Audio API and fed into a single MediaRecorder so the resulting blob
 * contains both sides of the conversation.
 *
 * Chrome requires `getDisplayMedia` with `video: true` to surface the tab
 * picker, and the therapist must tick "Share tab audio" in that dialog. If
 * they forget, `start()` throws `TabAudioNotSharedError` so the UI can re-
 * prompt with a clear message.
 *
 * While recording, the merged blob is backed up to IndexedDB every 10 seconds
 * (same resilience loop as `AudioRecorder`), so a tab crash mid-call loses at
 * most the last few seconds. The RecoveryBanner picks up orphaned backups.
 */

import { saveRecordingToIDB } from "./audioRecorder";

export class TabAudioNotSharedError extends Error {
  constructor() {
    super('Tab audio was not shared');
    this.name = 'TabAudioNotSharedError';
  }
}

export type RecorderState = 'idle' | 'recording' | 'stopped';

export class TelehealthRecorder {
  private micStream: MediaStream | null = null;
  private displayStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private mimeType = 'audio/webm';
  private state: RecorderState = 'idle';
  private saveInterval: ReturnType<typeof setInterval> | null = null;

  constructor(private sessionId: string) {}

  private onStopCb: ((blob: Blob) => void) | null = null;
  private onDisplayEndedCb: (() => void) | null = null;
  private onErrorCb: ((err: Error) => void) | null = null;

  getState(): RecorderState {
    return this.state;
  }

  onStop(cb: (blob: Blob) => void) {
    this.onStopCb = cb;
  }

  onDisplayEnded(cb: () => void) {
    this.onDisplayEndedCb = cb;
  }

  onError(cb: (err: Error) => void) {
    this.onErrorCb = cb;
  }

  async start(): Promise<void> {
    if (this.state !== 'idle') {
      throw new Error('Recorder already started');
    }

    // 1. Ask for the tab share. video:true is required to show the tab
    //    picker; we discard the video track immediately so no screen
    //    pixels are recorded.
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });
    displayStream.getVideoTracks().forEach((t) => t.stop());

    const tabAudioTracks = displayStream.getAudioTracks();
    if (tabAudioTracks.length === 0) {
      displayStream.getTracks().forEach((t) => t.stop());
      throw new TabAudioNotSharedError();
    }
    this.displayStream = displayStream;

    // 2. Ask for the mic. If the user denies, clean up the display stream
    //    we already got.
    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.displayStream?.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
      throw err;
    }
    this.micStream = micStream;

    // 3. Mix mic + tab audio into a single MediaStream.
    const ctx = new AudioContext();
    const micSrc = ctx.createMediaStreamSource(micStream);
    const tabSrc = ctx.createMediaStreamSource(displayStream);
    const dest = ctx.createMediaStreamDestination();
    micSrc.connect(dest);
    tabSrc.connect(dest);
    this.audioContext = ctx;

    // 4. Pick the best supported MIME. Opus in WebM gives a compact file
    //    that Sarvam's transcriber accepts.
    this.mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';

    const recorder = new MediaRecorder(dest.stream, { mimeType: this.mimeType });
    this.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(this.chunks, { type: this.mimeType });
      this.cleanupStreams();
      this.state = 'stopped';
      // Final backup in case the browser dies during the upload that follows.
      try {
        await saveRecordingToIDB(this.sessionId, blob);
      } catch (err) {
        console.error('Failed to backup telehealth recording to IndexedDB:', err);
      }
      this.onStopCb?.(blob);
    };
    recorder.onerror = (event) => {
      const err = (event as unknown as { error?: DOMException }).error ?? new Error('Recorder error');
      this.onErrorCb?.(err instanceof Error ? err : new Error(String(err)));
    };
    this.mediaRecorder = recorder;

    // 5. If the therapist hits Chrome's "Stop sharing" bar, we lose the
    //    tab audio — stop the recording cleanly and let the UI know.
    tabAudioTracks[0].onended = () => {
      this.onDisplayEndedCb?.();
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      }
    };

    recorder.start(5000);
    this.state = 'recording';

    this.saveInterval = setInterval(() => {
      if (this.chunks.length > 0) {
        const backup = new Blob(this.chunks, { type: this.mimeType });
        saveRecordingToIDB(this.sessionId, backup).catch((err) =>
          console.error('Failed to backup telehealth recording to IndexedDB:', err)
        );
      }
    }, 10000);
  }

  stop(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    } else {
      this.cleanupStreams();
      this.state = 'stopped';
    }
  }

  getMimeType(): string {
    return this.mimeType;
  }

  private cleanupStreams() {
    if (this.saveInterval) {
      clearInterval(this.saveInterval);
      this.saveInterval = null;
    }
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.displayStream?.getTracks().forEach((t) => t.stop());
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close().catch(() => { /* already closed */ });
    }
    this.micStream = null;
    this.displayStream = null;
    this.audioContext = null;
  }
}

export function isTelehealthRecordingSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') return false;
  if (typeof window.MediaRecorder === 'undefined') return false;
  const ua = navigator.userAgent;
  const isChromium = /Chrome|Chromium|Edg/.test(ua);
  const isMobile = /Mobile|Android|iPhone|iPad|iPod/.test(ua);
  return isChromium && !isMobile;
}
