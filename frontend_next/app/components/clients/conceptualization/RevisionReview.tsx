"use client";

import { useState } from "react";
import type { ProposedRevision, RevisionStatus } from "../../../../lib/types/api";
import { CHANGE_TYPE_META, EvidenceList } from "./shared";

/**
 * Slices 07 + 08 — review proposed revisions and accept/reject each.
 *
 * Slice 07 shows the proposals as a read-only review list (each with its
 * change_type label, rationale, evidence, and target). Slice 08 lets the
 * therapist accept/reject each individually, then apply — which calls the
 * apply-revisions endpoint and produces a new version.
 */
export function RevisionReview({
    revisions,
    basedOnVersion,
    onApply,
    onDiscard,
    isApplying,
}: {
    revisions: ProposedRevision[];
    basedOnVersion?: number;
    onApply: (decided: ProposedRevision[]) => void;
    onDiscard: () => void;
    isApplying: boolean;
}) {
    // Track each proposal's decision locally; default is "pending" (undecided).
    const [decisions, setDecisions] = useState<RevisionStatus[]>(() =>
        revisions.map((r) => (r.status === "accepted" || r.status === "rejected" ? r.status : "pending")),
    );

    const setDecision = (index: number, status: RevisionStatus) => {
        setDecisions((prev) => prev.map((d, i) => (i === index ? status : d)));
    };

    const decidedCount = decisions.filter((d) => d !== "pending").length;
    const acceptedCount = decisions.filter((d) => d === "accepted").length;
    const allDecided = decidedCount === revisions.length;

    const handleApply = () => {
        if (!allDecided || isApplying) return;
        const decided = revisions.map((r, i) => ({ ...r, status: decisions[i] }));
        onApply(decided);
    };

    return (
        <div className="rounded-2xl border border-blue-100 bg-blue-50/40 p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-blue-700">rate_review</span>
                    <div>
                        <h3 className="text-sm font-semibold text-stone-700">Proposed Changes</h3>
                        <p className="text-xs text-stone-400 font-light">
                            {revisions.length} proposed change{revisions.length === 1 ? "" : "s"}
                            {basedOnVersion != null ? ` since v${basedOnVersion}` : ""}. Accept or reject each, then apply.
                        </p>
                    </div>
                </div>
                <button
                    onClick={onDiscard}
                    disabled={isApplying}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-500 hover:text-stone-700 rounded-lg hover:bg-white/70 transition-colors disabled:opacity-50"
                >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                    Dismiss
                </button>
            </div>

            <div className="space-y-3">
                {revisions.map((rev, i) => (
                    <RevisionCard
                        key={i}
                        revision={rev}
                        decision={decisions[i]}
                        onAccept={() => setDecision(i, "accepted")}
                        onReject={() => setDecision(i, "rejected")}
                        disabled={isApplying}
                    />
                ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-stone-400 font-light">
                    {decidedCount}/{revisions.length} decided
                    {allDecided ? ` · ${acceptedCount} accepted will form a new version` : ""}
                </p>
                <button
                    onClick={handleApply}
                    disabled={!allDecided || isApplying}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    title={allDecided ? "Apply decisions and create a new version" : "Decide on every proposal first"}
                >
                    <span className={`material-symbols-outlined text-[18px] font-light ${isApplying ? "animate-spin" : ""}`}>
                        {isApplying ? "sync" : "done_all"}
                    </span>
                    {isApplying ? "Applying…" : "Apply Decisions"}
                </button>
            </div>
        </div>
    );
}

function RevisionCard({
    revision,
    decision,
    onAccept,
    onReject,
    disabled,
}: {
    revision: ProposedRevision;
    decision: RevisionStatus;
    onAccept: () => void;
    onReject: () => void;
    disabled: boolean;
}) {
    const meta = CHANGE_TYPE_META[revision.change_type] ?? {
        label: revision.change_type,
        style: "bg-stone-100 text-stone-500 border-stone-200",
        icon: "edit",
    };
    const targetLabel =
        revision.target_id === "new"
            ? `New element${revision.target_section ? ` in ${revision.target_section}` : ""}`
            : `Targets element ${revision.target_id.slice(0, 8)}`;

    return (
        <div
            className={`rounded-xl border bg-white p-4 transition-colors ${decision === "accepted"
                ? "border-sage-text/40 ring-1 ring-sage-text/20"
                : decision === "rejected"
                    ? "border-stone-200 opacity-60"
                    : "border-stone-100"
                }`}
        >
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest border ${meta.style}`}>
                    <span className="material-symbols-outlined text-[12px]">{meta.icon}</span>
                    {meta.label}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-widest text-stone-400">{targetLabel}</span>
            </div>

            <p className="text-sm text-stone-700 font-light leading-relaxed">{revision.text}</p>

            {revision.rationale && (
                <p className="mt-2 text-xs text-stone-500 font-light leading-relaxed">
                    <span className="font-medium text-stone-400 uppercase tracking-widest text-[10px]">Rationale: </span>
                    {revision.rationale}
                </p>
            )}

            <EvidenceList evidence={revision.evidence} />

            <div className="mt-3 flex items-center gap-2">
                <button
                    onClick={onAccept}
                    disabled={disabled}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-50 ${decision === "accepted"
                        ? "bg-sage-light text-sage-text border-transparent"
                        : "bg-white text-stone-500 border-stone-200 hover:border-sage-text/40 hover:text-sage-text"
                        }`}
                >
                    <span className="material-symbols-outlined text-[16px]">check</span>
                    Accept
                </button>
                <button
                    onClick={onReject}
                    disabled={disabled}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-50 ${decision === "rejected"
                        ? "bg-stone-100 text-stone-600 border-stone-300"
                        : "bg-white text-stone-500 border-stone-200 hover:border-stone-300 hover:text-stone-700"
                        }`}
                >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                    Reject
                </button>
            </div>
        </div>
    );
}
