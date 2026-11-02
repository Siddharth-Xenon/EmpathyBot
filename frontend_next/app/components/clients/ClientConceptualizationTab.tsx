"use client";

import { useCallback, useEffect, useState } from "react";
import { clientsService } from "../../../lib/api/clients";
import type {
    CaseConceptualization,
    ProposedRevision,
} from "../../../lib/types/api";
import { conceptualizationToMarkdown } from "./conceptualization/shared";
import { FormulationView } from "./conceptualization/FormulationView";
import { FormulationEditor } from "./conceptualization/FormulationEditor";
import { RiskPanel } from "./conceptualization/RiskPanel";
import { RevisionReview } from "./conceptualization/RevisionReview";
import { VersionHistory } from "./conceptualization/VersionHistory";

/**
 * Case Conceptualization tab — the living CBT formulation surface.
 *
 * Orchestrates the read view (slice 02/03), risk panel (slice 04), editing
 * (slice 05), staleness signal (slice 06), revision review (slice 07), and
 * accept/reject + version history (slice 08). A prominent, non-dismissible
 * AI-draft disclaimer always sits at the top — this is a hypothesis for
 * clinical review, never an assessment.
 */
export function ClientConceptualizationTab({
    clientId,
    clientName,
}: {
    clientId: string;
    clientName: string;
}) {
    const [concept, setConcept] = useState<CaseConceptualization | null>(null);
    const [stale, setStale] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    // Slices 07/08 — proposed revisions awaiting therapist review.
    const [revisions, setRevisions] = useState<ProposedRevision[] | null>(null);
    const [basedOnVersion, setBasedOnVersion] = useState<number | undefined>(undefined);
    const [isApplying, setIsApplying] = useState(false);

    // Slice 05 — edit mode.
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // Slice 08 — version history.
    const [showHistory, setShowHistory] = useState(false);
    const [versions, setVersions] = useState<CaseConceptualization[] | null>(null);
    const [versionsLoading, setVersionsLoading] = useState(false);

    // Slice 03 — copy-as-text feedback.
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const res = await clientsService.getConceptualization(clientId);
            setConcept(res?.conceptualization ?? null);
            setStale(res?.stale ?? false);
        } catch {
            setError("Failed to load the case conceptualization.");
        } finally {
            setIsLoading(false);
        }
    }, [clientId]);

    useEffect(() => {
        load();
    }, [load]);

    /**
     * Generate (first version) or refresh (propose revisions). The POST may
     * return EITHER a fresh `conceptualization` (no current version / force)
     * OR a set of `revisions` — handle both per the locked contract.
     */
    const handleGenerate = async (force: boolean) => {
        if (isGenerating) return;
        setIsGenerating(true);
        setError(null);
        setNotice(null);
        setRevisions(null);
        setBasedOnVersion(undefined);
        try {
            const res = await clientsService.generateConceptualization(clientId, force);
            if (!res) {
                // 204 — no transcribed sessions yet to formulate from.
                setNotice("Transcribe at least one session before generating a conceptualization.");
                return;
            }
            if (res.revisions) {
                setRevisions(res.revisions.length > 0 ? res.revisions : null);
                setBasedOnVersion(res.based_on_version);
                if (res.revisions.length === 0) {
                    setNotice("No changes proposed. Your formulation is unchanged.");
                }
            } else if (res.conceptualization) {
                setConcept(res.conceptualization);
                setStale(res.stale ?? false);
                setRevisions(null);
                setVersions(null);
            }
        } catch {
            setError("Failed to generate the case conceptualization.");
        } finally {
            setIsGenerating(false);
        }
    };

    const handleApplyRevisions = async (decided: ProposedRevision[]) => {
        if (isApplying) return;
        setIsApplying(true);
        setError(null);
        try {
            const res = await clientsService.applyRevisions(clientId, decided);
            setConcept(res.conceptualization);
            setRevisions(null);
            setBasedOnVersion(undefined);
            setStale(false);
            setVersions(null); // invalidate cached history
        } catch {
            setError("Failed to apply the revisions.");
        } finally {
            setIsApplying(false);
        }
    };

    const handleSaveEdit = async (edited: CaseConceptualization) => {
        if (isSaving) return;
        setIsSaving(true);
        setError(null);
        try {
            const res = await clientsService.patchConceptualization(clientId, edited);
            setConcept(res.conceptualization);
            setIsEditing(false);
            setVersions(null); // invalidate cached history
        } catch {
            setError("Failed to save your edits.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleToggleHistory = async () => {
        const next = !showHistory;
        setShowHistory(next);
        if (next && !versions) {
            setVersionsLoading(true);
            try {
                const res = await clientsService.getConceptualizationVersions(clientId);
                setVersions(res.versions);
            } catch {
                setVersions([]);
            } finally {
                setVersionsLoading(false);
            }
        }
    };

    const handleCopy = () => {
        if (!concept || copied) return;
        const md = conceptualizationToMarkdown(concept, clientName);
        navigator.clipboard.writeText(md).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        });
    };

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-stone-400 gap-4">
                <span className="material-symbols-outlined text-[28px] animate-spin">sync</span>
                <p className="text-sm font-light">Loading conceptualization…</p>
            </div>
        );
    }

    if (!concept) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed border-stone-100 rounded-2xl bg-stone-50/50">
                <div className="size-16 bg-white rounded-full shadow-sm flex items-center justify-center mb-6 text-stone-300">
                    <span className="material-symbols-outlined text-[32px] font-light">schema</span>
                </div>
                <h3 className="text-lg font-medium text-stone-600 mb-2">No Conceptualization Yet</h3>
                <p className="text-stone-400 font-light text-sm max-w-[340px] mb-6">
                    Generate an AI-drafted CBT formulation for {clientName} from their transcribed
                    sessions. This becomes available once at least one session has been transcribed.
                </p>
                {error && <p className="text-sm text-red-500 mb-4">{error}</p>}
                {notice && <p role="status" className="text-sm text-stone-600 mb-4">{notice}</p>}
                <button
                    onClick={() => handleGenerate(false)}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all disabled:opacity-50 disabled:cursor-wait"
                >
                    <span className={`material-symbols-outlined text-[18px] font-light ${isGenerating ? "animate-spin" : ""}`}>
                        {isGenerating ? "sync" : "auto_awesome"}
                    </span>
                    {isGenerating ? "Generating…" : "Generate Conceptualization"}
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-8">
            {/* Non-dismissible AI-draft disclaimer (issue 01) */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex items-start gap-3">
                <span className="material-symbols-outlined text-amber-600 text-[22px] mt-0.5 shrink-0">info</span>
                <div>
                    <p className="text-sm font-semibold text-amber-800">AI-drafted hypothesis — requires clinical review</p>
                    <p className="text-sm text-amber-700 mt-0.5 leading-relaxed">{concept.disclaimer}</p>
                </div>
            </div>

            {/* Risk panel pinned to the top (slice 04) — persistent, non-blocking */}
            <RiskPanel risk={concept.risk} />

            {/* Staleness indicator (slice 06) — non-blocking */}
            {stale && !isEditing && !revisions && (
                <div className="bg-blue-50/60 border border-blue-100 rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-blue-800 font-light flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px] text-blue-600">update</span>
                        New session(s) since this formulation — a refresh may surface new material.
                    </p>
                    <button
                        onClick={() => handleGenerate(false)}
                        disabled={isGenerating}
                        className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-blue-200 text-blue-700 text-[13px] font-medium rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                    >
                        <span className={`material-symbols-outlined text-[16px] font-light ${isGenerating ? "animate-spin" : ""}`}>
                            {isGenerating ? "sync" : "refresh"}
                        </span>
                        {isGenerating ? "Refreshing…" : "Refresh"}
                    </button>
                </div>
            )}

            {/* Meta + actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-stone-400">
                    <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-500 font-medium uppercase tracking-widest">
                        v{concept.version}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-sand-light text-sand-text font-medium uppercase tracking-widest">
                        {concept.status === "therapist_reviewed" ? "Reviewed" : "AI Draft"}
                    </span>
                </div>
                {!isEditing && (
                    <div className="flex flex-wrap items-center gap-2">
                        <ActionButton icon={copied ? "check_circle" : "content_copy"} label={copied ? "Copied!" : "Copy"} onClick={handleCopy} highlight={copied} />
                        <ActionButton icon="edit" label="Edit" onClick={() => setIsEditing(true)} disabled={isGenerating || isApplying} />
                        <ActionButton icon="history" label={showHistory ? "Hide History" : "History"} onClick={handleToggleHistory} active={showHistory} />
                        <ActionButton
                            icon={isGenerating ? "sync" : "refresh"}
                            label={isGenerating ? "Refreshing…" : "Refresh"}
                            onClick={() => handleGenerate(false)}
                            disabled={isGenerating || isApplying}
                            spin={isGenerating}
                        />
                    </div>
                )}
            </div>

            {error && <p className="text-sm text-red-500">{error}</p>}
            {notice && <p role="status" className="text-sm text-stone-600">{notice}</p>}

            {/* Proposed revisions review (slices 07/08) */}
            {revisions && !isEditing && (
                <RevisionReview
                    revisions={revisions}
                    basedOnVersion={basedOnVersion}
                    onApply={handleApplyRevisions}
                    onDiscard={() => { setRevisions(null); setBasedOnVersion(undefined); }}
                    isApplying={isApplying}
                />
            )}

            {/* Version history (slice 08) */}
            {showHistory && !isEditing && (
                <div className="rounded-2xl border border-stone-100 bg-stone-50/40 p-5">
                    <h3 className="text-[10px] font-bold text-stone-300 uppercase tracking-widest mb-4">Version History</h3>
                    {versionsLoading ? (
                        <div className="flex items-center justify-center py-8 text-stone-400 gap-2">
                            <span className="material-symbols-outlined text-[20px] animate-spin">sync</span>
                            <span className="text-sm font-light">Loading history…</span>
                        </div>
                    ) : (
                        <VersionHistory versions={versions ?? []} currentVersion={concept.version} />
                    )}
                </div>
            )}

            {/* Body: editor (slice 05) or read view (slice 02/03) */}
            {isEditing ? (
                <FormulationEditor
                    concept={concept}
                    onSave={handleSaveEdit}
                    onCancel={() => setIsEditing(false)}
                    isSaving={isSaving}
                />
            ) : (
                <FormulationView concept={concept} />
            )}
        </div>
    );
}

function ActionButton({
    icon,
    label,
    onClick,
    disabled,
    active,
    highlight,
    spin,
}: {
    icon: string;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    active?: boolean;
    highlight?: boolean;
    spin?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-wait ${highlight
                ? "bg-sage-light text-sage-text border-transparent"
                : active
                    ? "bg-stone-100 text-stone-700 border-stone-200"
                    : "bg-white border-stone-200 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
        >
            <span className={`material-symbols-outlined text-[16px] font-light ${spin ? "animate-spin" : ""}`}>{icon}</span>
            {label}
        </button>
    );
}
