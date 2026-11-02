"use client";

import Link from "next/link";
import type {
    CaseConceptualization,
    Evidence,
    Hypothesis,
} from "../../../../lib/types/api";

export const CONFIDENCE_LABELS: Record<string, string> = {
    tentative: "Tentative",
    supported: "Supported",
    well_established: "Well established",
};

export const CONFIDENCE_STYLES: Record<string, string> = {
    tentative: "bg-stone-100 text-stone-500 border-stone-200",
    supported: "bg-blue-50 text-blue-700 border-blue-100",
    well_established: "bg-sage-light text-sage-text border-transparent",
};

export const RISK_TYPE_LABELS: Record<string, string> = {
    SI: "Suicidal Ideation",
    SH: "Self-Harm",
    abuse: "Abuse",
    substance: "Substance Use",
};

export const RISK_SOURCE_LABELS: Record<string, string> = {
    profile: "Client profile",
    session_risk_flag: "Session flag",
};

export const CHANGE_TYPE_META: Record<string, { label: string; style: string; icon: string }> = {
    add: { label: "New", style: "bg-sage-light text-sage-text border-transparent", icon: "add_circle" },
    strengthen: { label: "Strengthened", style: "bg-blue-50 text-blue-700 border-blue-100", icon: "trending_up" },
    contradict: { label: "Now contradicted", style: "bg-red-50 text-red-700 border-red-100", icon: "report" },
    modify: { label: "Modified", style: "bg-amber-50 text-amber-700 border-amber-200", icon: "edit_note" },
};

export const SOURCE_TYPE_LABELS: Record<string, string> = {
    transcript: "Transcript",
    note: "Clinical note",
    memory: "Memory",
};

/** Section header in the house style. */
export function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
    return (
        <section className="space-y-4">
            <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] font-light text-stone-400">{icon}</span>
                <h3 className="text-[10px] font-bold text-stone-300 uppercase tracking-widest">{title}</h3>
            </div>
            <div className="space-y-4">{children}</div>
        </section>
    );
}

export function SubSection({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <p className="text-xs font-medium text-stone-400 mb-2">{label}</p>
            {children}
        </div>
    );
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
    const style = CONFIDENCE_STYLES[confidence] ?? CONFIDENCE_STYLES.tentative;
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest border ${style}`}>
            {CONFIDENCE_LABELS[confidence] ?? confidence}
        </span>
    );
}

/** Small marker shown on elements the therapist has edited (slice 05). */
export function EditedBadge() {
    return (
        <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest bg-sand-light text-sand-text border border-transparent"
            title="Edited by therapist"
        >
            <span className="material-symbols-outlined text-[12px]">edit</span>
            Edited
        </span>
    );
}

/**
 * Renders the evidence behind a hypothesis (slice 03). Transcript-sourced
 * evidence (carries session_id + segment_id) becomes a clickable affordance
 * that deep-links CROSS-PAGE to that session's transcript at the segment,
 * reusing the SourceTag visual language. Note/memory evidence is static.
 */
export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
    if (!evidence || evidence.length === 0) return null;
    return (
        <ul className="mt-3 space-y-2 border-t border-stone-100 pt-3">
            {evidence.map((ev, i) => (
                <EvidenceItem key={i} evidence={ev} />
            ))}
        </ul>
    );
}

function EvidenceItem({ evidence }: { evidence: Evidence }) {
    const sourceLabel = SOURCE_TYPE_LABELS[evidence.source_type] ?? evidence.source_type;
    const isTranscriptJump =
        evidence.source_type === "transcript" && !!evidence.session_id && !!evidence.segment_id;

    const body = (
        <>
            {evidence.quote && (
                <p className="text-[13px] text-stone-600 font-light leading-relaxed italic">
                    &ldquo;{evidence.quote}&rdquo;
                </p>
            )}
            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-widest text-stone-400">
                <span className="material-symbols-outlined text-[12px]">
                    {evidence.source_type === "transcript" ? "graphic_eq" : evidence.source_type === "memory" ? "psychology" : "description"}
                </span>
                {sourceLabel}
                {isTranscriptJump && (
                    <span className="inline-flex items-center gap-0.5 text-sage-text">
                        <span className="material-symbols-outlined text-[12px]">arrow_forward</span>
                        Verify in transcript
                    </span>
                )}
            </span>
        </>
    );

    if (isTranscriptJump) {
        return (
            <li>
                <Link
                    href={`/session?id=${evidence.session_id}&segment=${evidence.segment_id}&tab=transcript`}
                    className="group block rounded-lg border border-stone-100 bg-white px-3 py-2 hover:border-sage-text/30 hover:bg-sage-light/20 transition-colors"
                    title="Open this moment in the transcript"
                >
                    {body}
                </Link>
            </li>
        );
    }

    return (
        <li className="rounded-lg border border-stone-100 bg-stone-50/60 px-3 py-2">{body}</li>
    );
}

/** Serialize a whole formulation to Markdown (slice 03 copy-as-text). */
export function conceptualizationToMarkdown(concept: CaseConceptualization, clientName: string): string {
    const lines: string[] = [];
    const push = (s = "") => lines.push(s);

    push(`# Case Conceptualization — ${clientName}`);
    push();
    push(`_Version ${concept.version} · ${concept.status === "therapist_reviewed" ? "Therapist reviewed" : "AI draft"}_`);
    push();
    push(`> ${concept.disclaimer}`);
    push();

    const renderHypotheses = (heading: string, items: Hypothesis[]) => {
        push(`## ${heading}`);
        push();
        if (!items || items.length === 0) {
            push("_None drafted._");
            push();
            return;
        }
        for (const h of items) {
            const conf = CONFIDENCE_LABELS[h.confidence] ?? h.confidence;
            push(`- ${h.text} _(${conf}${h.edited_by_therapist ? ", edited" : ""})_`);
            for (const ev of h.evidence ?? []) {
                const src = SOURCE_TYPE_LABELS[ev.source_type] ?? ev.source_type;
                if (ev.quote) push(`    - "${ev.quote}" — ${src}`);
                else push(`    - ${src}`);
            }
        }
        push();
    };

    renderHypotheses("Presenting Problems", concept.presenting_problems);

    // Risk
    push(`## Risk Formulation`);
    push();
    if (concept.risk.indicators.length > 0) {
        for (const ind of concept.risk.indicators) {
            const label = RISK_TYPE_LABELS[ind.type] ?? ind.type;
            const src = RISK_SOURCE_LABELS[ind.source] ?? ind.source;
            push(`- **${label}** (${src})${ind.detail ? `: ${ind.detail}` : ""}`);
        }
        push();
    }
    if (concept.risk.understanding) {
        push(concept.risk.understanding);
        push();
    }

    // 5 Ps
    push(`## The 5 Ps Formulation`);
    push();
    renderHypotheses("Predisposing", concept.five_ps.predisposing);
    renderHypotheses("Precipitating", concept.five_ps.precipitating);
    push(`### Perpetuating (Maintenance Cycles)`);
    push();
    if (concept.five_ps.perpetuating.length === 0) {
        push("_None drafted._");
        push();
    } else {
        for (const cyc of concept.five_ps.perpetuating) {
            push(`- **${cyc.name || cyc.text}**`);
            if (cyc.name && cyc.text) push(`    - ${cyc.text}`);
            for (const step of cyc.steps ?? []) push(`    - → ${step}`);
        }
        push();
    }
    renderHypotheses("Protective", concept.five_ps.protective);

    // Cognitive model
    push(`## Cognitive Model`);
    push();
    renderHypotheses("Core beliefs", concept.cognitive_model.core_beliefs);
    renderHypotheses("Intermediate beliefs", concept.cognitive_model.intermediate_beliefs);
    renderHypotheses("Coping strategies", concept.cognitive_model.coping_strategies);
    push(`### Situation links`);
    push();
    if (concept.cognitive_model.situations.length === 0) {
        push("_None drafted._");
        push();
    } else {
        for (const s of concept.cognitive_model.situations) {
            if (s.text) push(`- ${s.text}`);
            push(`    - Situation: ${s.situation}`);
            push(`    - Automatic thought: ${s.automatic_thought}`);
            push(`    - Meaning: ${s.meaning}`);
            push(`    - Emotion: ${s.emotion}`);
            push(`    - Behaviour: ${s.behaviour}`);
        }
        push();
    }

    return lines.join("\n").trimEnd();
}
