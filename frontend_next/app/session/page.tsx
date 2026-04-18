"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import {
  sessionsService,
  transcribeService,
  templatesService,
  Session,
  Transcription,
  Artifact,
  TranscriptSegment,
  NoteTemplate,
} from "../../lib/api";
import { clientsService } from "../../lib/api/clients";
import type { Client } from "../../lib/types/api";
import {
  TelehealthRecorder,
  TabAudioNotSharedError,
  isTelehealthRecordingSupported,
} from "../../lib/audioRecorder";

type TabKey = "transcript" | "notes" | "insights";

function statusBadge(status: string) {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    created: { bg: "bg-sand-light", text: "text-sand-text", label: "Pending Upload" },
    transcribed: { bg: "bg-sage-light", text: "text-sage-text", label: "Transcribed" },
    completed: { bg: "bg-blue-mist", text: "text-blue-text", label: "Completed" },
  };
  const s = map[status] ?? { bg: "bg-stone-100", text: "text-stone-500", label: status };
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

function formatDate(d?: string) {
  if (!d) return "No Date";
  try { return format(parseISO(d), "MMM dd, yyyy"); } catch { return d; }
}
function formatTime(d?: string) {
  if (!d) return "TBD";
  try { return format(parseISO(d), "hh:mm a"); } catch { return d; }
}
function formatRelative(d?: string) {
  if (!d) return "";
  try {
    const diff = Date.now() - new Date(d).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  } catch { return ""; }
}

function SessionDetailInner() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("id");

  const [session, setSession] = useState<Session | null>(null);
  const [transcription, setTranscription] = useState<Transcription | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>("transcript");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningFeature, setRunningFeature] = useState<string | null>(null);
  const [templates, setTemplates] = useState<NoteTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [notesText, setNotesText] = useState("");
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [speakerFlipped, setSpeakerFlipped] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
    const [clientRiskFlags, setClientRiskFlags] = useState<string[]>([]);
    const [isEditingTime, setIsEditingTime] = useState(false);
  const [editMin, setEditMin] = useState("");
  const [editSec, setEditSec] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const minRef = useRef<HTMLInputElement | null>(null);
  const secRef = useRef<HTMLInputElement | null>(null);

  function fmtTime(s: number) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, "0")}`;
  }

  const seekTo = useCallback((t: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(t, el.duration || Infinity));
    setCurrentTime(el.currentTime);
  }, []);

  function startEditing() {
    const m = Math.floor(currentTime / 60);
    const s = Math.floor(currentTime % 60);
    setEditMin(String(m));
    setEditSec(String(s).padStart(2, "0"));
    setIsEditingTime(true);
    setTimeout(() => minRef.current?.select(), 0);
  }

  function commitEdit() {
    const m = parseInt(editMin, 10) || 0;
    const s = parseInt(editSec, 10) || 0;
    seekTo(m * 60 + s);
    setIsEditingTime(false);
    const el = audioRef.current;
    if (el && el.paused) {
      el.play();
      setIsPlaying(true);
    }
  }

  function cancelEdit() {
    setIsEditingTime(false);
  }

  function handleMinKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") { commitEdit(); return; }
    if (e.key === "Escape") { cancelEdit(); return; }
    if (e.key === "ArrowRight" || e.key === ":") {
      e.preventDefault();
      secRef.current?.select();
    }
  }

  function handleSecKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") { commitEdit(); return; }
    if (e.key === "Escape") { cancelEdit(); return; }
    if (e.key === "Backspace" && editSec === "") {
      e.preventDefault();
      minRef.current?.select();
      return;
    }
    if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      minRef.current?.select();
    }
  }

  function handleMinChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "");
    setEditMin(v);
    if (v.length >= 2) secRef.current?.select();
  }

  function handleSecChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, 2);
    setEditSec(v);
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }

  useEffect(() => {
    if (!sessionId) {
      setError("No session ID provided.");
      setIsLoading(false);
      return;
    }

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const [detailRes, transcriptRes, artifactsRes] = await Promise.allSettled([
          sessionsService.getSessionDetails(sessionId!),
          sessionsService.getSessionTranscript(sessionId!),
          sessionsService.getArtifacts(sessionId!),
        ]);

        if (detailRes.status === "fulfilled") {
          setSession(detailRes.value.session);
          setNotesText(detailRes.value.session?.notes ?? "");
        } else {
          setError("Failed to load session details.");
          return;
        }

        if (transcriptRes.status === "fulfilled") {
          setTranscription(transcriptRes.value.transcription);
        }

        if (artifactsRes.status === "fulfilled") {
          setArtifacts(artifactsRes.value.artifacts || []);
        }

        // Fetch templates (non-blocking, failure is non-critical)
        try {
          const tpls = await templatesService.listTemplates();
          setTemplates(tpls);
          const def = tpls.find(t => t.is_default);
          if (def) setSelectedTemplateId(def._id);
        } catch { /* templates unavailable, use backend default */ }
      } catch (e: any) {
        setError(e.message || "Something went wrong.");
      } finally {
        setIsLoading(false);
      }
    }

    load();
  }, [sessionId]);

  // Fetch client risk flags when session loads
  useEffect(() => {
    if (!session?.client_id) return;
    clientsService.fetchClientDetails(session.client_id)
      .then((c: Client) => setClientRiskFlags(c.risk_flags || []))
      .catch(() => {});
  }, [session?.client_id]);


  const hasTranscript = transcription && transcription.transcript && transcription.transcript.length > 0;
  const documentationArtifact = artifacts.find(a => a.artifact_type === "documentation");
  const analysisArtifact = artifacts.find(a => a.artifact_type === "analysis");
  const summaryArtifact = artifacts.find(a => a.artifact_type === "summary");
  const hasAudio = !!(session?.audio_file_path);

  const featureToTab: Record<string, TabKey> = {
    summary: "notes",
    documentation: "notes",
    analysis: "insights",
  };

  async function handleFeatureClick(feature: 'analysis' | 'summary' | 'documentation', forceRegenerate: boolean = false) {
    if (!sessionId || !hasTranscript || runningFeature) return;

    if (!forceRegenerate) {
      const existing = artifacts.find(a => a.artifact_type === feature);
      if (existing) {
        setActiveTab(featureToTab[feature] || "notes");
        return;
      }
    }

    setRunningFeature(feature);
    try {
      await sessionsService.runFeature(sessionId, feature,
        feature === "documentation" && selectedTemplateId ? selectedTemplateId : undefined
      );
      const refreshed = await sessionsService.getArtifacts(sessionId);
      setArtifacts(refreshed.artifacts || []);
      setActiveTab(featureToTab[feature] || "notes");
    } catch (e: any) {
      console.error(`Failed to run ${feature}:`, e);
    } finally {
      setRunningFeature(null);
    }
  }

  async function handleSaveNotes(text: string) {
    if (!sessionId) return;
    setNotesSaving(true);
    try {
      await sessionsService.updateSessionNotes(sessionId, text || null);
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2000);
    } catch (e) {
      console.error("Failed to save notes:", e);
    } finally {
      setNotesSaving(false);
    }
  }

  function handleExport() {
    if (!documentationArtifact || copyFeedback) return;
    const content = documentationArtifact.content;
    const sections = content.content;
    const docFormat = content.document_format || "Document";
    let md = `# ${docFormat} Notes\n\n`;
    if (sections && sections.length > 0) {
      for (const section of sections) {
        md += `## ${section.section_name}\n\n`;
        if (!section.content_blocks) continue;
        if (typeof section.content_blocks === "string") {
          md += `${section.content_blocks}\n\n`;
        } else if (Array.isArray(section.content_blocks)) {
          for (const block of section.content_blocks) {
            const text = typeof block === "string" ? block : block.text;
            if (text) md += `${text}\n\n`;
          }
        }
      }
    }
    navigator.clipboard.writeText(md.trimEnd()).then(() => {
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    });
  }

  function handleSourceClick(segmentId: string) {
    if (!transcription || !transcription.transcript) return;
    const segment = transcription.transcript.find(s => s.id === segmentId);
    if (segment && segment.start_time !== undefined) {
      setActiveTab("transcript");
      // Use setTimeout to allow the tab to render before seeking/scrolling
      setTimeout(() => {
        seekTo(segment.start_time!);
      }, 50);
    } else {
      setActiveTab("transcript");
    }
  }

  async function handleSegmentEdit(segmentId: string, newText: string) {
    if (!sessionId || !transcription) return;
    // Optimistic update
    setTranscription(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        transcript: prev.transcript.map(seg =>
          seg.id === segmentId ? { ...seg, text: newText } : seg
        ),
      };
    });
    try {
      await sessionsService.updateTranscriptSegment(sessionId, segmentId, newText);
    } catch (e: any) {
      console.error("Failed to save segment edit:", e);
      // Revert on failure by refetching
      const fresh = await sessionsService.getSessionTranscript(sessionId);
      setTranscription(fresh.transcription);
    }
  }

  if (isLoading) {
    return (
      <div className="bg-warm-white font-sans min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-4">
            <div className="size-10 border-2 border-stone-200 border-t-stone-500 rounded-full animate-spin mx-auto"></div>
            <p className="text-stone-400 font-light text-sm">Loading session…</p>
          </div>
        </main>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="bg-warm-white font-sans min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-4 max-w-md">
            <span className="material-symbols-outlined text-stone-300 text-5xl">error_outline</span>
            <h2 className="text-xl font-medium text-stone-700">Session Not Found</h2>
            <p className="text-stone-400 font-light text-sm">{error || "Could not load the session."}</p>
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors mt-4">
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              Back to Dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-warm-white font-sans text-stone-700 antialiased min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 py-6 md:px-8 md:py-10 flex flex-col min-h-0">
        {/* Risk Flag Banner */}
        {clientRiskFlags.length > 0 && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl px-6 py-4 flex items-start gap-3">
            <span className="material-symbols-outlined text-amber-600 text-[24px] mt-0.5 shrink-0">warning</span>
            <div>
              <p className="text-sm font-semibold text-amber-800">Known Risk History</p>
              <p className="text-sm text-amber-700 mt-0.5">
                This client has a documented history of: {clientRiskFlags.map(f => {
                  const labels: Record<string, string> = { SI: "Suicidal Ideation", SH: "Self-Harm", abuse_history: "Abuse History", substance_use: "Substance Use" };
                  return labels[f] || f;
                }).join(", ")}
              </p>
            </div>
          </div>
        )}
        {/* Breadcrumb + Session Header */}
        <div className="mb-10 space-y-6">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-medium text-stone-400">
            <Link className="hover:text-stone-600 transition-colors" href="/">Dashboard</Link>
            <span className="text-stone-300">/</span>
            <span className="text-stone-600">{session.client_name}</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-8">
            <div>
              <div className="flex items-center gap-4 mb-3">
                <h1 className="text-3xl font-light text-stone-800 tracking-tight">{session.client_name}</h1>
                {statusBadge(session.status)}
                {hasAudio && (
                  <>
                    <audio
                      ref={audioRef}
                      src={sessionsService.getAudioUrl(sessionId!)}
                      onEnded={() => setIsPlaying(false)}
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                      preload="metadata"
                    />
                    <span className="w-px h-5 bg-stone-200"></span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={togglePlay}
                        className="text-stone-400 hover:text-sage-text transition-colors"
                        title={isPlaying ? "Pause" : "Play"}
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {isPlaying ? "pause" : "play_arrow"}
                        </span>
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={duration || 1}
                        step={0.1}
                        value={currentTime}
                        onChange={(e) => seekTo(Number(e.target.value))}
                        className="w-28 h-1 appearance-none bg-stone-200 rounded-full cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-stone-400 hover:[&::-webkit-slider-thumb]:bg-sage-text [&::-moz-range-thumb]:w-2.5 [&::-moz-range-thumb]:h-2.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-stone-400 [&::-moz-range-thumb]:border-0"
                      />
                      {isEditingTime ? (
                        <span
                          className="text-[11px] font-light tabular-nums inline-flex items-baseline"
                          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) commitEdit(); }}
                        >
                          <input
                            ref={minRef}
                            type="text"
                            inputMode="numeric"
                            value={editMin}
                            onChange={handleMinChange}
                            onKeyDown={handleMinKey}
                            className="w-[1.2em] text-[11px] font-light text-stone-400 bg-transparent outline-none text-right p-0 border-0 tabular-nums"
                          />
                          <span className="text-stone-400">:</span>
                          <input
                            ref={secRef}
                            type="text"
                            inputMode="numeric"
                            value={editSec}
                            onChange={handleSecChange}
                            onKeyDown={handleSecKey}
                            className="w-[1.4em] text-[11px] font-light text-stone-400 bg-transparent outline-none text-left p-0 border-0 tabular-nums"
                          />
                          <span className="text-stone-300"> / {fmtTime(duration)}</span>
                        </span>
                      ) : (
                        <button
                          onClick={startEditing}
                          className="text-[11px] font-light text-stone-400 hover:text-stone-600 transition-colors tabular-nums cursor-text"
                          title="Click to jump to a specific time"
                        >
                          {fmtTime(currentTime)}
                          <span className="text-stone-300"> / {fmtTime(duration)}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
              <div className="flex items-center gap-6 text-stone-500 text-sm font-light">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-stone-300">calendar_today</span>
                  {formatDate(session.session_date)}
                </span>
                <span className="w-px h-4 bg-stone-200"></span>
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-stone-300">schedule</span>
                  {formatTime(session.session_date)}
                </span>
              </div>
            </div>
            {session.notes && (
              <div className="bg-white border border-stone-100 rounded-xl p-5 max-w-lg w-full lg:w-auto shadow-subtle">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold text-stone-300 uppercase tracking-widest">Session Notes</p>
                  <span className="text-[10px] text-stone-300">{formatRelative(session.updated_at)}</span>
                </div>
                <p className="text-stone-600 text-sm leading-relaxed font-light italic">
                  &quot;{session.notes}&quot;
                </p>
              </div>
            )}
          </div>
        </div>


        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Sidebar */}
          <div className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-28">

            {/* Processing & Analysis */}
            <div className="bg-white rounded-2xl shadow-subtle flex-1 flex flex-col">
              <div className="px-6 py-4 border-b border-stone-50">
                <h3 className="font-medium text-stone-800 text-sm flex items-center gap-2">
                  <span className="material-symbols-outlined text-stone-400 text-[20px]">psychology</span>
                  Processing &amp; Analysis
                </h3>
              </div>
              <div className="p-2 flex-1">
                <div className="flex flex-col gap-0.5">
                  <FeatureRow
                    icon="summarize"
                    title="Clinical Summary"
                    description="Key highlights from transcript"
                    unlocked={!!hasTranscript}
                    done={!!summaryArtifact}
                    loading={runningFeature === "summary"}
                    onClick={() => handleFeatureClick("summary")}
                  />
                  <FeatureRow
                    icon="analytics"
                    title="Sentiment Analysis"
                    description="Emotional patterns & themes"
                    unlocked={!!hasTranscript}
                    done={!!analysisArtifact}
                    loading={runningFeature === "analysis"}
                    onClick={() => handleFeatureClick("analysis")}
                  />
                  <div className="mt-2 pt-2 border-t border-dashed border-stone-100">
                    {templates.length > 0 && (
                      <div className="px-4 py-2 flex items-center gap-2">
                        <span className="material-symbols-outlined text-stone-300 text-[16px]">draft</span>
                        <select
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="flex-1 text-xs text-stone-600 bg-transparent border border-stone-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-stone-400 transition-colors font-medium"
                        >
                          <option value="">Default (SOAP)</option>
                          {templates.map(t => (
                            <option key={t._id} value={t._id}>{t.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <FeatureRow
                      icon="description"
                      title="Documentation"
                      description="Generate SOAP/DAP notes"
                      unlocked={!!hasTranscript}
                      done={!!documentationArtifact}
                      loading={runningFeature === "documentation"}
                      onClick={() => handleFeatureClick("documentation")}
                    />
                  </div>
                </div>
              </div>
              <div className="px-6 py-4 bg-stone-50/50 rounded-b-2xl border-t border-stone-50 text-center">
                <p className="text-[11px] text-stone-400 flex items-center justify-center gap-1.5">
                  <span className="material-symbols-outlined text-[14px]">info</span>
                  {hasTranscript ? "AI processing available" : "Upload audio to enable AI processing"}
                </p>
              </div>
            </div>
          </div>

          {/* Right Content Area - Tabs */}
          <div className="lg:col-span-8 flex flex-col min-h-[400px] h-[500px] lg:h-[calc(100svh-14rem)]">
            <div className="bg-white rounded-2xl shadow-subtle flex-1 flex flex-col overflow-hidden border border-stone-100/60">
              {/* Tab Header */}
              <div className="px-6 pt-4 lg:px-8 lg:pt-6 pb-0 border-b border-stone-50 flex items-center justify-between bg-white">
                <div className="flex gap-6">
                  <TabButton active={activeTab === "transcript"} disabled={!hasTranscript} onClick={() => setActiveTab("transcript")}>
                    Transcript
                  </TabButton>
                  <TabButton active={activeTab === "notes"} disabled={false} onClick={() => setActiveTab("notes")}>
                    Documentation
                  </TabButton>
                  <TabButton active={activeTab === "insights"} disabled={!analysisArtifact} onClick={() => setActiveTab("insights")}>
                    Insights
                  </TabButton>
                </div>
                <div className="pb-2 flex gap-1">
                  <button
                    onClick={() => window.print()}
                    disabled={!documentationArtifact}
                    className={`p-2 transition-colors ${documentationArtifact ? "text-stone-300 hover:text-stone-500" : "text-stone-200 cursor-not-allowed"}`}
                    title="Print"
                  >
                    <span className="material-symbols-outlined text-[20px]">print</span>
                  </button>
                  <button
                    onClick={handleExport}
                    disabled={!documentationArtifact || copyFeedback}
                    className={`p-2 transition-colors ${copyFeedback ? "text-sage-text" : documentationArtifact ? "text-stone-300 hover:text-stone-500" : "text-stone-200 cursor-not-allowed"}`}
                    title={copyFeedback ? "Copied!" : "Copy to clipboard"}
                  >
                    <span className="material-symbols-outlined text-[20px]">{copyFeedback ? "check_circle" : "ios_share"}</span>
                  </button>
                </div>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto">
                {activeTab === "transcript" && (
                  hasTranscript ? (
                    <TranscriptView segments={transcription!.transcript} currentTime={currentTime} isPlaying={isPlaying} speakerFlipped={speakerFlipped} onToggleSpeaker={() => setSpeakerFlipped(f => !f)} onSeekAndPlay={(t) => { seekTo(t); const el = audioRef.current; if (el && el.paused) { el.play(); setIsPlaying(true); } }} onEditSegment={handleSegmentEdit} />
                  ) : (
                    <SessionIngestionState sessionId={sessionId!} onUploadComplete={() => window.location.reload()} />
                  )
                )}

                {activeTab === "notes" && (
                  <DocumentationView
                    artifact={documentationArtifact ?? null}
                    onSourceClick={handleSourceClick}
                    onRegenerate={() => handleFeatureClick("documentation", true)}
                    isRegenerating={runningFeature === "documentation"}
                    notesText={notesText}
                    onNotesChange={setNotesText}
                    onSaveNotes={handleSaveNotes}
                    notesSaving={notesSaving}
                    notesSaved={notesSaved}
                  />
                )}

                {activeTab === "insights" && (
                  analysisArtifact ? (
                    <ArtifactView artifact={analysisArtifact} />
                  ) : (
                    <EmptyState
                      icon="analytics"
                      title="No Insights Yet"
                      description="Run Sentiment Analysis to generate emotional patterns and themes from the transcript."
                    />
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

/* ────────────────────── Sub-components ────────────────────── */

function Header() {
  return (
    <header className="flex items-center justify-between whitespace-nowrap bg-warm-white/80 backdrop-blur-md px-6 py-4 md:px-10 md:py-6 sticky top-0 z-50 border-b border-stone-100/50">
      <div className="flex items-center gap-12">
        <div className="flex items-center gap-6">
          <Link className="flex items-center gap-2 text-stone-400 hover:text-stone-600 transition-colors" href="/">
            <span className="material-symbols-outlined font-light">arrow_back</span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="size-9 bg-stone-100 rounded-xl flex items-center justify-center text-stone-600">
              <span className="material-symbols-outlined text-[20px] font-light">spa</span>
            </div>
            <h2 className="text-stone-700 text-lg font-medium tracking-tight">EmpathySpace</h2>
          </div>
        </div>
        <nav className="hidden md:flex items-center gap-8">
          <Link className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="/">Dashboard</Link>
          <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Patients</a>
          <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Schedule</a>
          <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Settings</a>
        </nav>
      </div>
      <div className="flex items-center gap-6">
        <button className="relative p-2 text-stone-400 hover:text-stone-600 transition-colors rounded-full hover:bg-stone-50">
          <span className="material-symbols-outlined font-light text-[22px]">notifications</span>
          <span className="absolute top-2.5 right-2.5 size-1.5 bg-stone-400 rounded-full ring-2 ring-white"></span>
        </button>
        <div className="bg-stone-200 rounded-full size-9 flex items-center justify-center text-stone-500 text-sm font-medium cursor-pointer">
          <span className="material-symbols-outlined text-[20px]">person</span>
        </div>
      </div>
    </header>
  );
}

function TabButton({ active, disabled, onClick, children }: { active: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`pb-3 text-xs font-semibold tracking-wide uppercase border-b-2 transition-colors ${active
        ? "text-stone-800 border-stone-800"
        : disabled
          ? "text-stone-300 border-transparent cursor-not-allowed"
          : "text-stone-400 border-transparent hover:text-stone-600"
        }`}
    >
      {children}
    </button>
  );
}

function FeatureRow({ icon, title, description, unlocked, done, loading, onClick }: { icon: string; title: string; description: string; unlocked: boolean; done: boolean; loading?: boolean; onClick?: () => void }) {
  return (
    <div
      onClick={unlocked && !loading ? onClick : undefined}
      className={`group px-4 py-3 rounded-xl flex items-start gap-3 transition-colors ${loading ? "bg-stone-50/80 cursor-wait" : unlocked ? "hover:bg-stone-50 cursor-pointer" : "opacity-50 cursor-not-allowed"
        }`}
    >
      {loading ? (
        <div className="size-5 border-2 border-stone-200 border-t-sage-text rounded-full animate-spin mt-0.5 flex-shrink-0"></div>
      ) : (
        <span className={`material-symbols-outlined text-[20px] mt-0.5 ${done ? "text-sage-text" : "text-stone-300"}`}>
          {done ? "check_circle" : icon}
        </span>
      )}
      <div className="flex-1">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-stone-700">{title}</h4>
          {!unlocked && !loading && <span className="material-symbols-outlined text-stone-200 text-[16px]">lock</span>}
          {loading && <span className="text-[10px] text-sand-text font-semibold uppercase tracking-wide animate-pulse">Generating…</span>}
          {done && !loading && <span className="text-[10px] text-sage-text font-semibold uppercase tracking-wide">Done</span>}
        </div>
        <p className="text-xs text-stone-400 font-light mt-0.5">{loading ? "AI is processing the transcript…" : description}</p>
      </div>
    </div>
  );
}

function TranscriptView({ segments, currentTime, isPlaying, speakerFlipped, onToggleSpeaker, onSeekAndPlay, onEditSegment }: { segments: TranscriptSegment[]; currentTime: number; isPlaying: boolean; speakerFlipped?: boolean; onToggleSpeaker?: () => void; onSeekAndPlay: (t: number) => void; onEditSegment?: (segmentId: string, newText: string) => void }) {
  const getSpeakerLabel = (speaker: string) => {
    if (speakerFlipped) return speaker === "Speaker 0" ? "Client" : "Therapist";
    return speaker === "Speaker 0" ? "Therapist" : "Client";
  };
  const speakerColors: Record<string, { bg: string; activeBg: string; text: string; border: string; activeBorder: string; accent: string }> = {
    "Speaker 0": { bg: "bg-sage-light/30", activeBg: "bg-sage-light/80", text: "text-sage-text", border: "border-sage-text/10", activeBorder: "border-sage-text/40", accent: "border-l-sage-text" },
    "Speaker 1": { bg: "bg-blue-mist/30", activeBg: "bg-blue-mist/80", text: "text-blue-text", border: "border-blue-text/10", activeBorder: "border-blue-text/40", accent: "border-l-blue-text" },
  };

  const activeIndex = segments.findIndex((seg, i) => {
    if (seg.start_time === undefined) return false;
    const next = segments[i + 1];
    const end = seg.end_time ?? next?.start_time ?? Infinity;
    return currentTime >= seg.start_time && currentTime < end;
  });

  const activeRef = useRef<HTMLDivElement | null>(null);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isPlaying && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeIndex, isPlaying]);

  function startSegmentEdit(seg: TranscriptSegment) {
    if (!onEditSegment || !seg.id) return;
    setEditingSegmentId(seg.id);
    setDraftText(seg.text);
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }, 0);
  }

  function commitSegmentEdit(segId: string) {
    const trimmed = draftText.trim();
    const original = segments.find(s => s.id === segId)?.text ?? "";
    if (onEditSegment && trimmed && trimmed !== original) {
      onEditSegment(segId, trimmed);
    }
    setEditingSegmentId(null);
  }

  function cancelSegmentEdit() {
    setEditingSegmentId(null);
  }

  return (
    <div className="p-6 space-y-3">
      {onToggleSpeaker && (
        <div className="flex items-center justify-end mb-2">
          <button
            onClick={onToggleSpeaker}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-stone-200 text-stone-600 hover:bg-stone-50 hover:text-stone-800 transition-colors"
            title="Swap speaker labels"
          >
            <span className="material-symbols-outlined text-[14px]">swap_horiz</span>
            Swap Speakers
          </button>
        </div>
      )}
      {segments.map((seg, i) => {
        const color = speakerColors[seg.speaker] ?? { bg: "bg-stone-50/50", activeBg: "bg-stone-100", text: "text-stone-600", border: "border-stone-200/50", activeBorder: "border-stone-300", accent: "border-l-stone-500" };
        const isActive = i === activeIndex;
        const isEditing = editingSegmentId === seg.id;
        return (
          <div
            key={i}
            ref={isActive ? activeRef : undefined}
            onClick={() => !isEditing && seg.start_time !== undefined && onSeekAndPlay(seg.start_time)}
            className={`rounded-xl p-4 border transition-all duration-300 ${isEditing
              ? `${color.bg} ${color.border} border-l cursor-default`
              : isActive
                ? `${color.activeBg} ${color.activeBorder} ${color.accent} border-l-[4px] shadow-sm scale-[1.01] ring-1 ring-black/5 cursor-pointer`
                : `${color.bg} ${color.border} hover:bg-stone-50 hover:border-stone-200 border-l px-4 cursor-pointer`
              }`}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`text-[11px] font-semibold uppercase tracking-wide ${color.text}`}>
                {getSpeakerLabel(seg.speaker)}
              </span>
              {seg.start_time !== undefined && (
                <span className={`text-[10px] font-light transition-colors ${isActive ? "text-stone-500" : "text-stone-300"}`}>
                  {Math.floor(seg.start_time / 60)}:{String(Math.floor(seg.start_time % 60)).padStart(2, "0")}
                </span>
              )}
            </div>
            {isEditing ? (
              <div onClick={(e) => e.stopPropagation()}>
                <textarea
                  ref={textareaRef}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") { e.preventDefault(); cancelSegmentEdit(); }
                    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitSegmentEdit(seg.id); }
                  }}
                  onBlur={() => commitSegmentEdit(seg.id)}
                  rows={3}
                  className="w-full text-sm text-stone-700 leading-relaxed font-light bg-white/80 border border-stone-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:border-stone-400 focus:ring-1 focus:ring-stone-200 transition-colors"
                />
                <p className="text-[10px] text-stone-300 mt-1">Enter to save · Esc to cancel</p>
              </div>
            ) : (
              <p
                className={`text-sm text-stone-700 leading-relaxed font-light ${onEditSegment ? "cursor-text hover:text-stone-900" : ""}`}
                onClick={(e) => { e.stopPropagation(); startSegmentEdit(seg); }}
                title={onEditSegment ? "Click to edit" : undefined}
              >
                {seg.text}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SourceTag({ sources, onNavigate }: { sources: Record<string, string>; onNavigate: (segmentId: string) => void }) {
  const keys = Object.keys(sources);
  if (keys.length === 0) return null;

  const count = keys.length;
  const label = count === 1 ? "[1 source]" : `[${count} sources]`;
  const firstId = keys[0];

  return (
    <span className="relative inline-flex items-center group ml-1.5 align-middle">
      <button
        onClick={() => onNavigate(firstId)}
        className="text-[10px] font-medium text-sage-text bg-transparent hover:text-sage-700 transition-colors cursor-pointer"
        title={count === 1 ? "Navigate to source" : "Click to view first source, or hover for all"}
      >
        {label}
      </button>

      {/* Tooltip Content */}
      <span className="absolute bottom-full right-0 -mr-2 mb-1 w-64 p-1 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[100] cursor-default flex flex-col text-left whitespace-normal bg-stone-800 ring-1 ring-white/10">
        <span className="max-h-60 overflow-y-auto custom-scrollbar flex flex-col">
          {Object.entries(sources).map(([id, text], idx) => (
            <span
              key={id}
              onClick={(e) => { e.stopPropagation(); onNavigate(id); }}
              className={`flex flex-col p-2.5 rounded-lg cursor-pointer hover:bg-stone-700 transition-colors ${idx > 0 ? "mt-1 border-t border-stone-600/50 pt-3" : ""} ${count === 1 ? "!rounded-lg" : ""}`}
            >
              <span className="flex items-center justify-between mb-1.5">
                <span className="text-stone-400 text-[9px] uppercase tracking-wider font-semibold">Segment {id.slice(0, 5)}</span>
                <span className="material-symbols-outlined text-[12px] text-stone-400">arrow_forward</span>
              </span>
              <span className="font-light leading-relaxed text-[11.5px] text-stone-100">&quot;{text}&quot;</span>
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

function DocumentationView({
  artifact,
  onSourceClick,
  onRegenerate,
  isRegenerating,
  notesText,
  onNotesChange,
  onSaveNotes,
  notesSaving,
  notesSaved,
}: {
  artifact: Artifact | null;
  onSourceClick?: (segmentId: string) => void;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
  notesText: string;
  onNotesChange: (v: string) => void;
  onSaveNotes: (v: string) => void;
  notesSaving: boolean;
  notesSaved: boolean;
}) {
  const content = artifact?.content;
  const sections = content?.content;
  const docFormat = content?.document_format || "Document";

  return (
    <div className="p-8 space-y-8">

      {/* ── AI-Generated Documentation ── */}
      {artifact ? (
        <>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-sage-text text-[22px]">description</span>
              <h3 className="text-lg font-medium text-stone-800">{docFormat} Notes</h3>
            </div>
            <div className="flex items-center gap-3">
              {onRegenerate && (
                <button
                  onClick={onRegenerate}
                  disabled={isRegenerating}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${isRegenerating
                      ? "bg-stone-50 text-stone-400 cursor-wait"
                      : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-50 hover:text-stone-800"
                    }`}
                >
                  {isRegenerating ? (
                    <>
                      <div className="size-3 border-2 border-stone-200 border-t-stone-400 rounded-full animate-spin"></div>
                      Generating...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[14px]">refresh</span>
                      Regenerate
                    </>
                  )}
                </button>
              )}
              <span className="text-[10px] text-stone-300 font-light hidden sm:inline-block">
                Generated {formatRelative(artifact.created_at)}
              </span>
            </div>
          </div>

          {content?.risk_flags && content.risk_flags.risk_detected && (
            <div className="bg-red-50 border border-red-100 rounded-xl p-4 flex items-start gap-3">
              <span className="material-symbols-outlined text-red-500 text-[20px] mt-0.5">warning</span>
              <div>
                <p className="text-sm font-medium text-red-800">Risk Flags Detected</p>
                <p className="text-xs text-red-600 font-light mt-1">{content.risk_flags.explanation}</p>
              </div>
            </div>
          )}

          {sections && sections.length > 0 ? (
            <div className="space-y-6">
              {sections.map((section, i) => (
                <div key={i} className="bg-stone-50/50 rounded-xl p-6 border border-stone-100/50">
                  <h4 className="text-xs font-bold text-stone-400 uppercase tracking-widest mb-3">{section.section_name}</h4>
                  <div className="text-sm text-stone-700 leading-relaxed font-light space-y-2">
                    {!section.content_blocks ? (
                      <p className="text-stone-400 italic">No content generated for this section.</p>
                    ) : typeof section.content_blocks === "string" ? (
                      <p className="whitespace-pre-wrap">{section.content_blocks}</p>
                    ) : Array.isArray(section.content_blocks) ? (
                      section.content_blocks.map((block: any, j: number) => {
                        if (typeof block === "string") {
                          return <p key={j} className="whitespace-pre-wrap">{block}</p>;
                        }
                        return (
                          <span key={j} className="whitespace-pre-wrap leading-relaxed block w-full mb-2">
                            {block.text}
                            {block.source_line_ids && Object.keys(block.source_line_ids).length > 0 && (
                              <SourceTag sources={block.source_line_ids} onNavigate={onSourceClick ? onSourceClick : () => { }} />
                            )}
                          </span>
                        );
                      })
                    ) : (
                      <p className="text-stone-400 italic">Unable to display content.</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-400 font-light">No documentation content found.</p>
          )}

          {content?.metadata && (
            <div className="flex items-center gap-3 text-[10px] text-stone-300 pt-4 border-t border-stone-100">
              <span className="material-symbols-outlined text-[14px]">smart_toy</span>
              Generated by {content.metadata.model_used}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-12 text-center gap-4">
          <div className="size-12 bg-stone-50 border border-stone-100 rounded-xl flex items-center justify-center">
            <span className="material-symbols-outlined text-stone-300 text-2xl font-light">description</span>
          </div>
          <div>
            <p className="text-sm font-medium text-stone-600">No Documentation Yet</p>
            <p className="text-xs text-stone-400 font-light mt-1">Run the Documentation feature to generate SOAP/DAP notes from the transcript.</p>
          </div>
        </div>
      )}

      {/* ── Therapist Notes ── */}
      <div className="border-t border-stone-100 pt-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-stone-400 text-[18px]">edit_note</span>
            <h4 className="text-xs font-bold text-stone-400 uppercase tracking-widest">Therapist Notes</h4>
          </div>
          <button
            onClick={() => onSaveNotes(notesText)}
            disabled={notesSaving || notesSaved}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${notesSaved
                ? "bg-sage-light text-sage-text cursor-default"
                : notesSaving
                  ? "bg-stone-50 text-stone-400 cursor-wait"
                  : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-50 hover:text-stone-800"
              }`}
          >
            {notesSaved ? (
              <>
                <span className="material-symbols-outlined text-[14px]">check_circle</span>
                Saved
              </>
            ) : notesSaving ? (
              <>
                <div className="size-3 border-2 border-stone-200 border-t-stone-400 rounded-full animate-spin"></div>
                Saving…
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[14px]">save</span>
                Save
              </>
            )}
          </button>
        </div>
        <textarea
          id="therapist-notes"
          value={notesText}
          onChange={(e) => onNotesChange(e.target.value)}
          onBlur={(e) => onSaveNotes(e.target.value)}
          placeholder="Write your own observations, clinical impressions, or follow-up reminders here…"
          rows={6}
          className="w-full text-sm text-stone-700 leading-relaxed font-light bg-stone-50/50 border border-stone-100 rounded-xl px-4 py-3 resize-none focus:outline-none focus:border-stone-300 focus:ring-1 focus:ring-stone-200 focus:bg-white transition-all placeholder:text-stone-300"
        />
        <p className="text-[10px] text-stone-300 mt-2">Auto-saves when you click away.</p>
      </div>
    </div>
  );
}

function ArtifactView({ artifact }: { artifact: Artifact }) {
  const content = artifact.content;

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center gap-3">
        <span className="material-symbols-outlined text-blue-text text-[22px]">analytics</span>
        <h3 className="text-lg font-medium text-stone-800 capitalize">{artifact.artifact_type}</h3>
      </div>
      <div className="bg-stone-50/50 rounded-xl p-6 border border-stone-100/50">
        <pre className="text-sm text-stone-700 leading-relaxed font-light whitespace-pre-wrap font-sans">
          {typeof content === "object" ? JSON.stringify(content, null, 2) : String(content)}
        </pre>
      </div>
      <div className="flex items-center gap-3 text-[10px] text-stone-300 pt-4 border-t border-stone-100">
        <span className="material-symbols-outlined text-[14px]">smart_toy</span>
        Generated {formatRelative(artifact.created_at)} &middot; Status: {artifact.status}
      </div>
    </div>
  );
}

function EmptyState({ icon, title, description }: { icon: string; title: string; description: string }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-12 text-center min-h-[400px] relative">
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
      <div className="w-full max-w-md mx-auto relative z-10">
        <div className="flex justify-center mb-8">
          <div className="relative">
            <div className="size-16 bg-white border border-stone-100 rounded-xl shadow-sm flex items-center justify-center transform rotate-3 z-10 relative">
              <span className="material-symbols-outlined text-stone-300 text-3xl font-light">{icon}</span>
            </div>
            <div className="size-16 bg-stone-50 border border-stone-100 rounded-xl flex items-center justify-center absolute top-0 left-0 transform -rotate-6 -z-0"></div>
          </div>
        </div>
        <h3 className="text-xl font-medium text-stone-700 mb-3">{title}</h3>
        <p className="text-stone-400 font-light leading-relaxed text-sm">{description}</p>
      </div>
    </div>
  );
}

type IngestMode = "record" | "upload";
type RecordPhase = "idle" | "preflight" | "requesting" | "recording" | "uploading";

function SessionIngestionState({ sessionId, onUploadComplete }: { sessionId: string; onUploadComplete: () => void }) {
  const [supportsRecording, setSupportsRecording] = useState(false);
  const [mode, setMode] = useState<IngestMode>("upload");

  // Decide support on mount (avoids SSR / hydration mismatch).
  useEffect(() => {
    const ok = isTelehealthRecordingSupported();
    setSupportsRecording(ok);
    if (ok) setMode("record");
  }, []);

  return (
    <div className="flex-1 flex flex-col p-6 md:p-8">
      {supportsRecording && (
        <div className="mb-6 inline-flex self-center rounded-full bg-stone-50 border border-stone-100 p-1 text-xs font-medium">
          <button
            onClick={() => setMode("record")}
            className={`px-4 py-1.5 rounded-full transition-colors ${mode === "record" ? "bg-white text-stone-800 shadow-sm" : "text-stone-400 hover:text-stone-600"}`}
          >
            Record Telehealth Session
          </button>
          <button
            onClick={() => setMode("upload")}
            className={`px-4 py-1.5 rounded-full transition-colors ${mode === "upload" ? "bg-white text-stone-800 shadow-sm" : "text-stone-400 hover:text-stone-600"}`}
          >
            Upload File
          </button>
        </div>
      )}

      {mode === "record" && supportsRecording ? (
        <TelehealthRecordPanel sessionId={sessionId} onUploadComplete={onUploadComplete} onSwitchToUpload={() => setMode("upload")} />
      ) : (
        <UploadPanel
          sessionId={sessionId}
          onUploadComplete={onUploadComplete}
          showBrowserNotice={!supportsRecording}
        />
      )}
    </div>
  );
}

function TelehealthRecordPanel({
  sessionId,
  onUploadComplete,
  onSwitchToUpload,
}: {
  sessionId: string;
  onUploadComplete: () => void;
  onSwitchToUpload: () => void;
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

  function openPreflight() {
    setPreflightError(null);
    setPhase("preflight");
  }

  function closePreflight() {
    if (phase === "preflight") setPhase("idle");
  }

  async function uploadBlob(blob: Blob) {
    setPhase("uploading");
    const file = new File([blob], `telehealth-${Date.now()}.webm`, { type: blob.type || "audio/webm" });
    try {
      await transcribeService.uploadSessionAudio(sessionId, file);
      onUploadComplete();
    } catch (e: any) {
      console.error("Upload failed", e);
      alert(e.message || "Upload failed");
      setPhase("idle");
    }
  }

  async function confirmAndStart() {
    setPreflightError(null);
    setPhase("requesting");

    const recorder = new TelehealthRecorder();
    recorder.onStop((blob) => {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      uploadBlob(blob);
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
    // onStop callback transitions to 'uploading'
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
          The session is being captured. You can also end the recording by clicking the &ldquo;Stop sharing&rdquo; bar at the top of Chrome.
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

  // ── Uploading UI ──
  if (phase === "uploading") {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center min-h-[400px] gap-4">
        <div className="size-10 border-2 border-stone-200 border-t-stone-500 rounded-full animate-spin"></div>
        <p className="text-sm font-medium text-stone-700">Uploading recording &amp; transcribing…</p>
        <p className="text-xs text-stone-400 font-light max-w-md">This usually takes under a minute.</p>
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
        <h3 className="text-xl font-medium text-stone-700 mb-3">Record this session</h3>
        <p className="text-stone-400 font-light leading-relaxed text-sm mb-6">
          Captures your microphone and your Google Meet / Zoom tab&apos;s audio together, so both sides of the conversation end up in the transcript.
        </p>
        <button
          onClick={openPreflight}
          disabled={phase === "requesting"}
          className="px-5 py-2.5 bg-stone-800 hover:bg-stone-900 disabled:bg-stone-300 text-white text-sm font-medium rounded-xl transition-all shadow-sm inline-flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">fiber_manual_record</span>
          {phase === "requesting" ? "Starting…" : "Start Recording"}
        </button>
        <p className="text-[11px] text-stone-300 mt-4">
          Not on a call?{" "}
          <button onClick={onSwitchToUpload} className="underline hover:text-stone-500">
            Upload a file instead
          </button>
          .
        </p>
      </div>

      {phase === "preflight" && (
        <PreflightModal
          error={preflightError}
          onConfirm={confirmAndStart}
          onCancel={closePreflight}
          starting={false}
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
  starting,
}: {
  error: "missed-checkbox" | null;
  onConfirm: () => void;
  onCancel: () => void;
  starting: boolean;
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
            You didn&apos;t tick <strong>Share tab audio</strong>. Without it we can&apos;t hear the client. Please try again and make sure the toggle is on.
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
            disabled={starting}
            className="px-4 py-2 text-sm font-medium text-stone-500 hover:text-stone-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={starting}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-900 disabled:bg-stone-300 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2"
          >
            {starting ? (
              <>
                <div className="size-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                Starting…
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[16px]">share_windows</span>
                Continue &amp; Pick Tab
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function UploadPanel({
  sessionId,
  onUploadComplete,
  showBrowserNotice,
}: {
  sessionId: string;
  onUploadComplete: () => void;
  showBrowserNotice: boolean;
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    if (!file || isUploading) return;
    setIsUploading(true);
    try {
      await transcribeService.uploadSessionAudio(sessionId, file);
      onUploadComplete();
    } catch (e: any) {
      console.error("Upload failed", e);
      alert(e.message || "Upload failed");
      setIsUploading(false);
    }
  };

  return (
    <div
      className={`flex-1 flex flex-col items-center justify-center text-center min-h-[400px] relative transition-colors duration-200 ${isDragOver ? 'bg-sage-light/20 border-2 border-dashed border-sage-text/30 rounded-2xl m-4' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
    >
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
      <div className="w-full max-w-md mx-auto relative z-10">
        {showBrowserNotice && (
          <div className="mb-6 bg-amber-50 border border-amber-100 rounded-xl p-3 text-xs text-amber-800 text-left">
            Telehealth recording needs desktop Chrome or Edge. You can still upload an audio file recorded on your phone.
          </div>
        )}
        <div className="flex justify-center mb-8">
          <div className="relative">
            <div className="size-16 bg-white border border-stone-200 rounded-xl shadow-sm flex items-center justify-center transform rotate-3 z-10 relative transition-transform duration-300 hover:rotate-6">
              <span className="material-symbols-outlined text-stone-400 text-3xl font-light">
                {isUploading ? "hourglass_empty" : "audio_file"}
              </span>
            </div>
            <div className="size-16 bg-stone-50 border border-stone-100 rounded-xl flex items-center justify-center absolute top-0 left-0 transform -rotate-6 -z-0"></div>
          </div>
        </div>
        <h3 className="text-xl font-medium text-stone-700 mb-3">
          {isUploading ? "Uploading & Processing..." : "Upload a recording"}
        </h3>
        <p className="text-stone-400 font-light leading-relaxed text-sm mb-6">
          {isUploading
            ? "Please wait while we securely process the audio file."
            : "Drop an audio file here, or browse your device. We'll transcribe and diarize it automatically."}
        </p>
        {!isUploading && (
          <>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-sm font-medium rounded-xl transition-all shadow-sm inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">upload</span>
              Browse File
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ────────────────────── Page Export ────────────────────── */

export default function SessionDetail() {
  return (
    <Suspense fallback={
      <div className="bg-warm-white font-sans min-h-screen flex items-center justify-center">
        <div className="size-10 border-2 border-stone-200 border-t-stone-500 rounded-full animate-spin"></div>
      </div>
    }>
      <SessionDetailInner />
    </Suspense>
  );
}
