"use client";

import { useEffect, useState } from "react";
import { getAllSavedRecordings, SavedRecording, clearSavedRecording } from "../../../lib/audioRecorder";
import { transcribeService } from "../../../lib/api/transcribe";

export function RecoveryBanner({ currentSessionId }: { currentSessionId?: string }) {
  const [recordings, setRecordings] = useState<SavedRecording[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const saved = await getAllSavedRecordings();
        setRecordings(saved);
      } catch (e) {
        console.error("Failed to load saved recordings", e);
      }
    }
    load();
  }, []);

  const handleRecover = async (rec: SavedRecording) => {
    if (isUploading) return;
    setIsUploading(true);
    try {
      const file = new File([rec.blob], "recovered-recording.webm", { type: rec.blob.type });
      const upload = await transcribeService.uploadSessionAudio(rec.sessionId, file);

      // If we recovered the current session, reload right away — the session
      // page resumes polling the pending transcription and clears the backup
      // itself once transcription succeeds.
      if (rec.sessionId === currentSessionId) {
        window.location.reload();
        return;
      }

      // For other sessions, wait for the background transcription to finish
      // before clearing the local backup — it's the only copy until then.
      await transcribeService.waitForTranscription(rec.sessionId, upload.transcription_id);
      await clearSavedRecording(rec.sessionId);
      setRecordings(prev => prev.filter(r => r.sessionId !== rec.sessionId));
      alert("Recording successfully uploaded and transcribed for previous session.");
    } catch (e: any) {
      alert("Failed to recover recording: " + (e.message || "Unknown error"));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDiscard = async (sessionId: string) => {
    if (confirm("Are you sure you want to permanently delete this unsaved recording?")) {
      await clearSavedRecording(sessionId);
      setRecordings(prev => prev.filter(r => r.sessionId !== sessionId));
    }
  };

  if (recordings.length === 0) return null;

  return (
    <div className="w-full bg-stone-800 text-stone-100 p-4 border-b border-stone-900 shadow-md">
      <div className="max-w-[1400px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-red-400">warning</span>
          <div>
            <h4 className="text-sm font-semibold tracking-wide">Unsaved Recordings Detected</h4>
            <p className="text-xs text-stone-400 mt-1">
              We found {recordings.length} recording(s) that were interrupted before they could be uploaded to the server.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 w-full md:w-auto">
          {recordings.map((rec) => (
            <div key={rec.sessionId} className="flex items-center justify-between md:justify-end gap-3 bg-stone-900/50 p-2 rounded-lg border border-stone-700/50">
              <span className="text-xs font-mono text-stone-400">
                Session: {rec.sessionId.slice(-6)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleRecover(rec)}
                  disabled={isUploading}
                  className="px-3 py-1.5 bg-sage-text text-white text-xs font-medium rounded-md hover:bg-sage-600 transition-colors disabled:opacity-50"
                >
                  {isUploading ? "Processing..." : "Recover & Upload"}
                </button>
                <button
                  onClick={() => handleDiscard(rec.sessionId)}
                  disabled={isUploading}
                  className="px-3 py-1.5 bg-stone-700 text-stone-300 text-xs font-medium rounded-md hover:bg-red-900/50 hover:text-red-400 transition-colors"
                >
                  Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
