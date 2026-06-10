"use client";

import { useEffect, useRef, useState } from "react";
import {
  TelehealthRecorder,
  TabAudioNotSharedError,
} from "../../../lib/telehealthRecorder";

type RecordPhase = "idle" | "preflight" | "requesting" | "recording";

/**
 * Telehealth recording panel: captures the therapist's mic mixed with a
 * Meet/Zoom tab's audio. Walks the therapist through Chrome's tab picker
 * via a pre-flight modal ("Share tab audio" checkbox), then records with
 * IndexedDB crash backup handled inside TelehealthRecorder.
 *
 * The finished blob is handed to the parent via `onRecordingComplete`;
 * upload and backup cleanup are the parent's responsibility.
 */
export function TelehealthRecordPanel({
  sessionId,
  onRecordingComplete,
  onRecordingChange,
}: {
  sessionId: string;
  onRecordingComplete: (blob: Blob) => void;
  onRecordingChange?: (recording: boolean) => void;
}) {
  const [phase, setPhase] = useState<RecordPhase>("idle");
  const [preflightError, setPreflightError] = useState<"missed-checkbox" | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [shareEndedToast, setShareEndedToast] = useState(false);
  const recorderRef = useRef<TelehealthRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recorderRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    onRecordingChange?.(phase === "recording");
  }, [phase, onRecordingChange]);

  function openPreflight() {
    setPreflightError(null);
    setPhase("preflight");
  }

  function closePreflight() {
    if (phase === "preflight") setPhase("idle");
  }

  async function confirmAndStart() {
    setPreflightError(null);
    setPhase("requesting");

    const recorder = new TelehealthRecorder(sessionId);
    recorder.onStop((blob) => {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      onRecordingComplete(blob);
    });
    recorder.onDisplayEnded(() => {
      setShareEndedToast(true);
      setTimeout(() => setShareEndedToast(false), 4000);
    });
    recorder.onError((err) => {
      console.error("Recorder error", err);
    });

    try {
      await recorder.start();
    } catch (err: any) {
      if (err instanceof TabAudioNotSharedError) {
        setPreflightError("missed-checkbox");
        setPhase("preflight");
        return;
      }
      if (err?.name === "NotAllowedError" || err?.name === "AbortError") {
        setPhase("idle");
        return;
      }
      console.error("Failed to start recording", err);
      alert(err?.message || "Could not start recording.");
      setPhase("idle");
      return;
    }

    recorderRef.current = recorder;
    setElapsed(0);
    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    setPhase("recording");
  }

  function handleStop() {
    recorderRef.current?.stop();
    // onStop callback hands the blob to the parent for upload
  }

  function fmtElapsed(s: number) {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${String(sec).padStart(2, "0")}`;
  }

  // ── Recording (live) UI ──
  if (phase === "recording") {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center min-h-[400px] gap-6">
        <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-red-50 border border-red-100">
          <span className="size-2 rounded-full bg-red-500 animate-pulse"></span>
          <span className="text-xs font-semibold uppercase tracking-wide text-red-700">Recording mic + tab audio</span>
        </div>
        <div className="text-4xl font-light text-stone-700 tabular-nums">{fmtElapsed(elapsed)}</div>
        <p className="text-sm text-stone-400 font-light max-w-md">
          The session is being captured and backed up locally every few seconds. You can also end the
          recording by clicking the &ldquo;Stop sharing&rdquo; bar at the top of Chrome.
        </p>
        <button
          onClick={handleStop}
          className="px-5 py-2.5 bg-stone-800 hover:bg-stone-900 text-white text-sm font-medium rounded-xl transition-all shadow-sm inline-flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">stop_circle</span>
          Stop &amp; Upload
        </button>
      </div>
    );
  }

  // ── Idle / preflight UI ──
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center min-h-[400px] relative">
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
      <div className="w-full max-w-md mx-auto relative z-10">
        <div className="flex justify-center mb-8">
          <div className="relative">
            <div className="size-16 bg-white border border-stone-200 rounded-xl shadow-sm flex items-center justify-center transform rotate-3 z-10 relative">
              <span className="material-symbols-outlined text-stone-400 text-3xl font-light">headset_mic</span>
            </div>
            <div className="size-16 bg-stone-50 border border-stone-100 rounded-xl flex items-center justify-center absolute top-0 left-0 transform -rotate-6 -z-0"></div>
          </div>
        </div>
        <h3 className="text-xl font-medium text-stone-700 mb-3">Record telehealth session</h3>
        <p className="text-stone-400 font-light leading-relaxed text-sm mb-6">
          Captures your microphone and your Google Meet / Zoom tab&apos;s audio together, so both sides
          of the conversation end up in the transcript.
        </p>
        <button
          onClick={openPreflight}
          disabled={phase === "requesting"}
          className="px-5 py-2.5 bg-stone-800 hover:bg-stone-900 disabled:bg-stone-300 text-white text-sm font-medium rounded-xl transition-all shadow-sm inline-flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">fiber_manual_record</span>
          {phase === "requesting" ? "Starting…" : "Start Recording"}
        </button>
      </div>

      {phase === "preflight" && (
        <PreflightModal
          error={preflightError}
          onConfirm={confirmAndStart}
          onCancel={closePreflight}
        />
      )}

      {shareEndedToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-stone-800 text-white text-xs px-4 py-2.5 rounded-full shadow-lg">
          Screen share ended — recording stopped and uploaded.
        </div>
      )}
    </div>
  );
}

function PreflightModal({
  error,
  onConfirm,
  onCancel,
}: {
  error: "missed-checkbox" | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-stone-500 text-[28px]">info</span>
          <h3 className="text-lg font-medium text-stone-800">Before you record</h3>
        </div>

        {error === "missed-checkbox" && (
          <div className="bg-red-50 border border-red-100 rounded-xl p-3 text-xs text-red-700">
            You didn&apos;t tick <strong>Share tab audio</strong>. Without it we can&apos;t hear the
            client. Please try again and make sure the toggle is on.
          </div>
        )}

        <p className="text-sm text-stone-600 leading-relaxed">
          Chrome will ask what to share. Please:
        </p>
        <ol className="text-sm text-stone-600 space-y-2 list-decimal pl-5">
          <li>Choose the <strong>Chrome Tab</strong> option.</li>
          <li>Select the tab where Google Meet or Zoom is running.</li>
          <li>
            Tick <strong>&ldquo;Share tab audio&rdquo;</strong> at the bottom of the dialog.
            <span className="block text-xs text-stone-400 mt-0.5">If you skip this we can&apos;t capture the client&apos;s voice.</span>
          </li>
        </ol>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-stone-500 hover:text-stone-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[16px]">share_windows</span>
            Continue &amp; Pick Tab
          </button>
        </div>
      </div>
    </div>
  );
}
