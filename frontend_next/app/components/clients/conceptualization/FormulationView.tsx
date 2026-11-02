"use client";

import type {
    BeliefNode,
    CaseConceptualization,
    Hypothesis,
    MaintenanceCycle,
    SituationLink,
} from "../../../../lib/types/api";
import {
    ConfidenceBadge,
    EditedBadge,
    EvidenceList,
    Section,
    SubSection,
} from "./shared";

/**
 * Read-only render of every formulation section as structured text (slice 02),
 * each hypothesis carrying a confidence badge + its evidence (slice 03) and an
 * "edited" marker when the therapist has changed it (slice 05).
 */
export function FormulationView({ concept }: { concept: CaseConceptualization }) {
    return (
        <div className="flex flex-col gap-8">
            <Section title="Presenting Problems" icon="flag">
                <HypothesisList items={concept.presenting_problems} emptyLabel="No presenting problems drafted." />
            </Section>

            <Section title="The 5 Ps Formulation" icon="account_tree">
                <SubSection label="Predisposing">
                    <HypothesisList items={concept.five_ps.predisposing} emptyLabel="None drafted." />
                </SubSection>
                <SubSection label="Precipitating">
                    <HypothesisList items={concept.five_ps.precipitating} emptyLabel="None drafted." />
                </SubSection>
                <SubSection label="Perpetuating (maintenance cycles)">
                    <CycleList items={concept.five_ps.perpetuating} />
                </SubSection>
                <SubSection label="Protective">
                    <HypothesisList items={concept.five_ps.protective} emptyLabel="None drafted." />
                </SubSection>
            </Section>

            <Section title="Cognitive Model" icon="psychology">
                <SubSection label="Core beliefs">
                    <BeliefList items={concept.cognitive_model.core_beliefs} />
                </SubSection>
                <SubSection label="Intermediate beliefs">
                    <BeliefList items={concept.cognitive_model.intermediate_beliefs} />
                </SubSection>
                <SubSection label="Coping strategies">
                    <HypothesisList items={concept.cognitive_model.coping_strategies} emptyLabel="None drafted." />
                </SubSection>
                <SubSection label="Situation links">
                    <SituationList items={concept.cognitive_model.situations} />
                </SubSection>
            </Section>
        </div>
    );
}

function HypothesisCard({
    children,
    confidence,
    edited,
}: {
    children: React.ReactNode;
    confidence?: string;
    edited?: boolean;
}) {
    return (
        <div className="bg-stone-50 rounded-xl p-4 border border-transparent hover:border-stone-100 transition-colors">
            {(confidence || edited) && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {confidence && <ConfidenceBadge confidence={confidence} />}
                    {edited && <EditedBadge />}
                </div>
            )}
            {children}
        </div>
    );
}

function HypothesisList({ items, emptyLabel }: { items: Hypothesis[]; emptyLabel: string }) {
    if (!items || items.length === 0) {
        return <p className="text-sm text-stone-300 italic font-light">{emptyLabel}</p>;
    }
    return (
        <div className="space-y-2">
            {items.map((h, i) => (
                <HypothesisCard key={h.id ?? i} confidence={h.confidence} edited={h.edited_by_therapist}>
                    <p className="text-sm text-stone-700 font-light leading-relaxed">{h.text}</p>
                    <EvidenceList evidence={h.evidence} />
                </HypothesisCard>
            ))}
        </div>
    );
}

function BeliefList({ items }: { items: BeliefNode[] }) {
    if (!items || items.length === 0) {
        return <p className="text-sm text-stone-300 italic font-light">None drafted.</p>;
    }
    return (
        <div className="space-y-2">
            {items.map((b, i) => (
                <HypothesisCard key={b.id ?? i} confidence={b.confidence} edited={b.edited_by_therapist}>
                    <p className="text-sm text-stone-700 font-light leading-relaxed">{b.text}</p>
                    <EvidenceList evidence={b.evidence} />
                </HypothesisCard>
            ))}
        </div>
    );
}

function CycleList({ items }: { items: MaintenanceCycle[] }) {
    if (!items || items.length === 0) {
        return <p className="text-sm text-stone-300 italic font-light">None drafted.</p>;
    }
    return (
        <div className="space-y-2">
            {items.map((c, i) => (
                <HypothesisCard key={c.id ?? i} confidence={c.confidence} edited={c.edited_by_therapist}>
                    {c.name && <p className="text-sm font-medium text-stone-700 mb-1">{c.name}</p>}
                    {c.text && <p className="text-sm text-stone-700 font-light leading-relaxed">{c.text}</p>}
                    {c.steps && c.steps.length > 0 && (
                        <ol className="list-decimal list-inside mt-2 space-y-0.5 text-sm text-stone-500 font-light">
                            {c.steps.map((step, j) => (
                                <li key={j}>{step}</li>
                            ))}
                        </ol>
                    )}
                    <EvidenceList evidence={c.evidence} />
                </HypothesisCard>
            ))}
        </div>
    );
}

function SituationList({ items }: { items: SituationLink[] }) {
    if (!items || items.length === 0) {
        return <p className="text-sm text-stone-300 italic font-light">None drafted.</p>;
    }
    return (
        <div className="space-y-2">
            {items.map((s, i) => (
                <HypothesisCard key={s.id ?? i} confidence={s.confidence} edited={s.edited_by_therapist}>
                    {s.text && <p className="text-sm text-stone-700 font-light leading-relaxed mb-2">{s.text}</p>}
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
                        <SituationField label="Situation" value={s.situation} />
                        <SituationField label="Automatic thought" value={s.automatic_thought} />
                        <SituationField label="Meaning" value={s.meaning} />
                        <SituationField label="Emotion" value={s.emotion} />
                        <SituationField label="Behaviour" value={s.behaviour} />
                    </dl>
                    <EvidenceList evidence={s.evidence} />
                </HypothesisCard>
            ))}
        </div>
    );
}

function SituationField({ label, value }: { label: string; value?: string }) {
    if (!value) return null;
    return (
        <div className="flex flex-col">
            <dt className="text-[11px] text-stone-400 font-medium">{label}</dt>
            <dd className="text-stone-600 font-light">{value}</dd>
        </div>
    );
}
