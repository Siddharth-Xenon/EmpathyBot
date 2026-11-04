"use client";

import { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { transcribeService, TranscriptionFailedError } from "../../../lib/api/transcribe";
import { sessionsService } from "../../../lib/api/sessions";
import { AudioRecorder, clearSavedRecording } from "../../../lib/audioRecorder";
import { isTelehealthRecordingSupported } from "../../../lib/telehealthRecorder";
import { TelehealthRecordPanel } from "./TelehealthRecordPanel";

type IngestionPhase = "idle" | "uploading" | "transcribing";

// "pending" means an upload URL was issued but the upload was never
// finalized (multipart uploads are queued before they return). Treating it as
// in progress would show "Transcribing..." for the full poll timeout and then
// offer a retry the backend rejects, so only queue/worker states count here.
const IN_PROGRESS_STATUSES = new Set([
  "queued",
  "submitting",
  "provider_processing",
]);

export function SessionIngestion({ sessionId, onUploadComplete }: { sessionId: string; onUploadComplete: () => void }) {
  const [activeTab, setActiveTab] = useState<"record" | "telehealth" | "upload">("record");
  const [phase, setPhase] = useState<IngestionPhase>("idle");
  const isUploading = phase !== "idle";
  const [isDragOver, setIsDragOver] = useState(false);
  const [failedTranscriptionId, setFailedTranscriptionId] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  // 0-100 while the direct-to-GCS PUT is in progress; null when unknown
  // (e.g. the multipart fallback, which cannot report progress).
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Recording state
  const [recorder, setRecorder] = useState<AudioRecorder | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isTelehealthRecording, setIsTelehealthRecording] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Browser capability never changes during a session; the server snapshot
  // is false so SSR and the first client render match.
  const supportsTelehealth = useSyncExternalStore(
    () => () => {},
    isTelehealthRecordingSupported,
    () => false
  );

  // Timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingTime((t) => t + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // If the page is reloaded while a transcription job is still running in the
  // backend, resume polling instead of showing the upload UI again.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let transcriptionId: string | null = null;
      try {
        const res = await sessionsService.getSessionTranscript(sessionId);
        const t = res.transcription;
        if (cancelled || !t || !t._id || !IN_PROGRESS_STATUSES.has(t.status ?? "")) return;
        transcriptionId = t._id;
        setPhase("transcribing");
        await transcribeService.waitForTranscription(sessionId, t._id);
        if (cancelled) return;
        // The backup (if any) is only safe to clear once transcription succeeded.
        await clearSavedRecording(sessionId);
        onUploadComplete();
      } catch (e: any) {
        if (cancelled) return;
        if (e instanceof TranscriptionFailedError) {
          if (transcriptionId) setFailedTranscriptionId(transcriptionId);
          alert(e.message);
        }
        setPhase("idle");
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const handleUploadFile = async (
    file: File | Blob,
    filename: string = "recording.webm",
    options: { clearBackup?: boolean } = {}
  ) => {
    if (!file || isUploading) return;
    setFailedTranscriptionId(null);
    setUploadProgress(null);
    setPhase("uploading");
    let upload: { transcription_id: string } | null = null;
    try {
      const uploadFile = new File([file], filename, { type: file.type });
      upload = await transcribeService.uploadSessionAudio(
        sessionId,
        uploadFile,
        setUploadProgress
      );

      // Upload accepted (202) — the backend transcribes in the background.
      // Poll until the job reaches a terminal state.
      setPhase("transcribing");
      await transcribeService.waitForTranscription(sessionId, upload.transcription_id);

      // Clear the IndexedDB backup only after transcription completed, and
      // before onUploadComplete reloads the page — otherwise the
      // RecoveryBanner resurrects an already-processed recording.
      if (options.clearBackup) {
        await clearSavedRecording(sessionId);
      }
      onUploadComplete();
    } catch (e: any) {
      console.error("Upload or transcription failed", e);
      if (e instanceof TranscriptionFailedError && upload) {
        setFailedTranscriptionId(upload.transcription_id);
      }
      alert(e.message || "Upload failed");
      setPhase("idle");
    } finally {
      setUploadProgress(null);
    }
  };

  const handleRetry = async () => {
    if (!failedTranscriptionId || isRetrying) return;
    setIsRetrying(true);
    setPhase("transcribing");
    try {
      await transcribeService.retryTranscription(sessionId, failedTranscriptionId);
      await transcribeService.waitForTranscription(sessionId, failedTranscriptionId);
      setFailedTranscriptionId(null);
      await clearSavedRecording(sessionId);
      onUploadComplete();
    } catch (e: any) {
      alert(e.message || "Retry failed");
      setPhase("idle");
    } finally {
      setIsRetrying(false);
    }
  };

  const handleStartRecording = async () => {
    try {
      const newRecorder = new AudioRecorder(sessionId);
      await newRecorder.start();
      setRecorder(newRecorder);
      setIsRecording(true);
      setRecordingTime(0);
    } catch (e: any) {
      alert("Microphone access denied or unavailable.");
      console.error(e);
    }
  };

  const handleStopRecording = async () => {
    if (!recorder) return;
    try {
      const blob = await recorder.stop();
      setIsRecording(false);
      setRecorder(null);

      // Upload immediately upon stopping; the IndexedDB backup is cleared
      // inside handleUploadFile only if the upload succeeds.
      await handleUploadFile(blob, "live-recording.webm", { clearBackup: true });
    } catch (e) {
      console.error("Failed to stop or upload recording", e);
      setIsRecording(false);
    }
  };

  if (isUploading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center min-h-[400px] relative">
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
        <div className="w-full max-w-md mx-auto relative z-10">
          <div className="flex justify-center mb-8">
            <div className="relative">
              <div className="size-16 bg-white border border-stone-200 rounded-xl shadow-sm flex items-center justify-center transform rotate-3 z-10 relative animate-pulse">
                <span className="material-symbols-outlined text-stone-400 text-3xl font-light block animate-spin">
                  hourglass_empty
                </span>
              </div>
            </div>
          </div>
          {phase === "uploading" ? (
            <>
              <h3 className="text-xl font-medium text-stone-700 mb-3">Uploading audio...</h3>
              <p className="text-stone-400 font-light leading-relaxed text-sm">Please wait while we securely upload the audio file.</p>
              {uploadProgress !== null && (
                <div className="mt-6" aria-live="polite">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-stone-800 transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs font-light text-stone-400">
                    {uploadProgress}% uploaded
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <h3 className="text-xl font-medium text-stone-700 mb-3">Transcribing session...</h3>
              <p className="text-stone-400 font-light leading-relaxed text-sm">
                Your audio is uploaded and being transcribed. This can take several minutes for long sessions — it&apos;s safe to leave this page; the transcript will be ready when you return.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-[500px]">
      <div className="flex justify-center mt-8 mb-4">
        <div className="inline-flex bg-stone-100/50 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab("record")}
            disabled={isRecording || isTelehealthRecording}
            className={`px-4 sm:px-6 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === "record"
                ? "bg-white text-stone-800 shadow-sm"
                : "text-stone-400 hover:text-stone-600"
            }`}
          >
            Live Record
          </button>
          {supportsTelehealth && (
            <button
              onClick={() => setActiveTab("telehealth")}
              disabled={isRecording || isTelehealthRecording}
              className={`px-4 sm:px-6 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === "telehealth"
                  ? "bg-white text-stone-800 shadow-sm"
                  : "text-stone-400 hover:text-stone-600"
              }`}
            >
              Telehealth
            </button>
          )}
          <button
            onClick={() => setActiveTab("upload")}
            disabled={isRecording || isTelehealthRecording}
            className={`px-4 sm:px-6 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === "upload"
                ? "bg-white text-stone-800 shadow-sm"
                : "text-stone-400 hover:text-stone-600"
            }`}
          >
            Upload File
          </button>
        </div>
      </div>

      {failedTranscriptionId && (
        <div className="mx-8 mt-2 mb-4 rounded-2xl border border-red-100 bg-red-50/60 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-stone-700">Transcription failed</p>
            <p className="text-xs text-stone-400">
              Retry the job without re-uploading the audio.
            </p>
          </div>
          <button
            onClick={handleRetry}
            disabled={isRetrying}
            className="shrink-0 px-4 py-2 rounded-xl bg-stone-800 text-white text-sm font-medium disabled:opacity-50"
          >
            {isRetrying ? "Retrying…" : "Retry transcription"}
          </button>
        </div>
      )}

      {activeTab === "telehealth" && supportsTelehealth ? (
        <TelehealthRecordPanel
          sessionId={sessionId}
          onRecordingComplete={(blob) =>
            handleUploadFile(blob, "telehealth-recording.webm", { clearBackup: true })
          }
          onRecordingChange={setIsTelehealthRecording}
        />
      ) : activeTab === "record" ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center relative">
          <div className="absolute inset-0 opacity-[0.02] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
          
          <div className="bg-white rounded-3xl shadow-subtle border border-stone-100 p-10 w-full max-w-md relative z-10 flex flex-col items-center">
             <div className="mb-6 flex flex-col items-center">
                {isRecording ? (
                  <div className="size-20 bg-red-50 border-[6px] border-red-100 rounded-full flex items-center justify-center mb-6 animate-pulse">
                    <div className="size-6 bg-red-500 rounded-sm"></div>
                  </div>
                ) : (
                  <div className="size-20 bg-stone-50 border border-stone-100 rounded-full flex items-center justify-center mb-6 text-stone-400">
                    <span className="material-symbols-outlined text-4xl font-light">mic</span>
                  </div>
                )}
                
                <h3 className="text-3xl font-light text-stone-800 tracking-tight font-mono mb-2">
                  {formatTime(recordingTime)}
                </h3>
                
                {!isRecording && <p className="text-stone-400 text-sm font-light">Click to begin securely recording this session.</p>}
                {isRecording && <p className="text-red-400 text-sm font-medium animate-pulse">Recording locally to browser</p>}
             </div>

             {isRecording ? (
                <button
                  onClick={handleStopRecording}
                  className="px-8 py-3 bg-stone-800 text-white rounded-xl text-sm font-medium shadow-floating hover:bg-stone-700 transition-all flex items-center gap-2 w-full justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]">stop_circle</span>
                  Stop & Upload
                </button>
             ) : (
                <button
                  onClick={handleStartRecording}
                  className="px-8 py-3 bg-stone-800 text-white rounded-xl text-sm font-medium shadow-floating hover:bg-stone-700 transition-all flex items-center gap-2 w-full justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]">mic</span>
                  Start Recording
                </button>
             )}
             
             <div className="mt-8 pt-6 border-t border-stone-50 w-full flex items-start gap-3 text-left">
               <span className="material-symbols-outlined text-sage-text text-[20px]">shield_lock</span>
               <p className="text-xs text-stone-400 leading-relaxed font-light">
                 Audio is processed securely and directly in your browser. Auto-save is active to protect against network drops.
               </p>
             </div>
          </div>
        </div>
      ) : (
        <div
          className={`flex-1 flex flex-col items-center justify-center p-12 text-center relative transition-colors duration-200 ${isDragOver ? 'bg-sage-light/20 rounded-3xl m-8 border-2 border-dashed border-sage-text/30' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleUploadFile(file, file.name);
          }}
        >
          <div className="absolute inset-0 opacity-[0.02] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
          <div className="bg-white rounded-3xl shadow-subtle border border-stone-100 p-10 w-full max-w-md relative z-10">
            <div className="flex justify-center mb-6">
              <div className="size-16 bg-stone-50 border border-stone-100 rounded-xl flex items-center justify-center text-stone-400">
                <span className="material-symbols-outlined text-3xl font-light">audio_file</span>
              </div>
            </div>
            <h3 className="text-xl font-medium text-stone-800 mb-2">Upload Audio File</h3>
            <p className="text-stone-400 font-light text-sm mb-8 leading-relaxed">
              Drag & drop your session recording here, or browse your device to select a file.
            </p>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadFile(file, file.name);
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full px-6 py-3 bg-stone-50 border border-stone-200 hover:bg-stone-100 text-stone-700 text-sm font-medium rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">upload</span>
              Browse Device
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
