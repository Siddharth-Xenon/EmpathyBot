"use client";

import { useState } from "react";
import type {
    BeliefNode,
    CaseConceptualization,
    Hypothesis,
    MaintenanceCycle,
    SituationLink,
} from "../../../../lib/types/api";
import { Section, SubSection } from "./shared";

/**
 * Slice 05 — therapist editing.
 *
 * Lets the therapist edit the text of any formulation element, then save via
 * PATCH. The backend diffs the submitted concept against the current version,
 * sets `edited_by_therapist=true` on changed Hypothesis elements, and flips
 * `status` to `therapist_reviewed`. We submit the full edited concept and let
 * the backend own the diff + status transition per the locked contract.
 */
export function FormulationEditor({
    concept,
    onSave,
    onCancel,
    isSaving,
}: {
    concept: CaseConceptualization;
    onSave: (edited: CaseConceptualization) => void;
    onCancel: () => void;
    isSaving: boolean;
}) {
    // Local draft — a structurally-cloned working copy we mutate immutably.
    const [draft, setDraft] = useState<CaseConceptualization>(() => structuredClone(concept));

    const updateList = <T extends Hypothesis>(
        list: T[],
        index: number,
        patch: Partial<T>,
    ): T[] => list.map((item, i) => (i === index ? { ...item, ...patch } : item));

    const setPresenting = (index: number, text: string) =>
        setDraft((d) => ({ ...d, presenting_problems: updateList(d.presenting_problems, index, { text }) }));

    const setFivePsField = (
        group: "predisposing" | "precipitating" | "protective",
        index: number,
        text: string,
    ) =>
        setDraft((d) => ({
            ...d,
            five_ps: { ...d.five_ps, [group]: updateList(d.five_ps[group], index, { text }) },
        }));

    const setCycle = (index: number, patch: Partial<MaintenanceCycle>) =>
        setDraft((d) => ({
            ...d,
            five_ps: { ...d.five_ps, perpetuating: updateList(d.five_ps.perpetuating, index, patch) },
        }));

    const setBelief = (
        group: "core_beliefs" | "intermediate_beliefs",
        index: number,
        text: string,
    ) =>
        setDraft((d) => ({
            ...d,
            cognitive_model: {
                ...d.cognitive_model,
                [group]: updateList(d.cognitive_model[group], index, { text }),
            },
        }));

    const setCoping = (index: number, text: string) =>
        setDraft((d) => ({
            ...d,
            cognitive_model: {
                ...d.cognitive_model,
                coping_strategies: updateList(d.cognitive_model.coping_strategies, index, { text }),
            },
        }));

    const setSituation = (index: number, patch: Partial<SituationLink>) =>
        setDraft((d) => ({
            ...d,
            cognitive_model: {
                ...d.cognitive_model,
                situations: updateList(d.cognitive_model.situations, index, patch),
            },
        }));

    const setUnderstanding = (text: string) =>
        setDraft((d) => ({ ...d, risk: { ...d.risk, understanding: text } }));

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sand-light/60 border border-sand-text/10 px-4 py-3">
                <p className="text-xs text-sand-text font-medium flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px]">edit_note</span>
                    Editing — saving marks this as therapist-reviewed.
                </p>
                <div className="flex items-center gap-2">
                    <button
                        onClick={onCancel}
                        disabled={isSaving}
                        className="px-3.5 py-2 text-[13px] font-medium text-stone-500 hover:text-stone-700 rounded-lg hover:bg-white transition-colors disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => onSave(draft)}
                        disabled={isSaving}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-stone-800 text-stone-50 text-[13px] font-medium rounded-lg shadow-subtle hover:bg-stone-700 transition-all disabled:opacity-50 disabled:cursor-wait"
                    >
                        <span className={`material-symbols-outlined text-[16px] font-light ${isSaving ? "animate-spin" : ""}`}>
                            {isSaving ? "sync" : "save"}
                        </span>
                        {isSaving ? "Saving…" : "Save Changes"}
                    </button>
                </div>
            </div>

            <Section title="Presenting Problems" icon="flag">
                <EditList items={draft.presenting_problems} onChange={setPresenting} placeholder="Presenting problem…" />
            </Section>

            <Section title="The 5 Ps Formulation" icon="account_tree">
                <SubSection label="Predisposing">
                    <EditList items={draft.five_ps.predisposing} onChange={(i, t) => setFivePsField("predisposing", i, t)} placeholder="Predisposing factor…" />
                </SubSection>
                <SubSection label="Precipitating">
                    <EditList items={draft.five_ps.precipitating} onChange={(i, t) => setFivePsField("precipitating", i, t)} placeholder="Precipitating factor…" />
                </SubSection>
                <SubSection label="Perpetuating (maintenance cycles)">
                    {draft.five_ps.perpetuating.length === 0 ? (
                        <EmptyEdit />
                    ) : (
                        <div className="space-y-3">
                            {draft.five_ps.perpetuating.map((c, i) => (
                                <div key={c.id ?? i} className="bg-stone-50 rounded-xl p-4 space-y-2">
                                    <EditInput value={c.name} onChange={(v) => setCycle(i, { name: v })} placeholder="Cycle name…" small />
                                    <EditTextarea value={c.text} onChange={(v) => setCycle(i, { text: v })} placeholder="Cycle description…" />
                                </div>
                            ))}
                        </div>
                    )}
                </SubSection>
                <SubSection label="Protective">
                    <EditList items={draft.five_ps.protective} onChange={(i, t) => setFivePsField("protective", i, t)} placeholder="Protective factor…" />
                </SubSection>
            </Section>

            <Section title="Cognitive Model" icon="psychology">
                <SubSection label="Core beliefs">
                    <EditBeliefList items={draft.cognitive_model.core_beliefs} onChange={(i, t) => setBelief("core_beliefs", i, t)} />
                </SubSection>
                <SubSection label="Intermediate beliefs">
                    <EditBeliefList items={draft.cognitive_model.intermediate_beliefs} onChange={(i, t) => setBelief("intermediate_beliefs", i, t)} />
                </SubSection>
                <SubSection label="Coping strategies">
                    <EditList items={draft.cognitive_model.coping_strategies} onChange={setCoping} placeholder="Coping strategy…" />
                </SubSection>
                <SubSection label="Situation links">
                    {draft.cognitive_model.situations.length === 0 ? (
                        <EmptyEdit />
                    ) : (
                        <div className="space-y-3">
                            {draft.cognitive_model.situations.map((s, i) => (
                                <div key={s.id ?? i} className="bg-stone-50 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <EditInput value={s.situation} onChange={(v) => setSituation(i, { situation: v })} placeholder="Situation…" small />
                                    <EditInput value={s.automatic_thought} onChange={(v) => setSituation(i, { automatic_thought: v })} placeholder="Automatic thought…" small />
                                    <EditInput value={s.meaning} onChange={(v) => setSituation(i, { meaning: v })} placeholder="Meaning…" small />
                                    <EditInput value={s.emotion} onChange={(v) => setSituation(i, { emotion: v })} placeholder="Emotion…" small />
                                    <EditInput value={s.behaviour} onChange={(v) => setSituation(i, { behaviour: v })} placeholder="Behaviour…" small />
                                </div>
                            ))}
                        </div>
                    )}
                </SubSection>
            </Section>

            <Section title="Risk Understanding" icon="warning">
                <p className="text-xs text-stone-400 font-light mb-2">
                    Risk indicators are derived from the client profile and session flags and are not editable here.
                </p>
                <EditTextarea value={draft.risk.understanding} onChange={setUnderstanding} placeholder="Risk understanding…" />
            </Section>
        </div>
    );
}

function EmptyEdit() {
    return <p className="text-sm text-stone-300 italic font-light">Nothing to edit here.</p>;
}

function EditList<T extends Hypothesis>({
    items,
    onChange,
    placeholder,
}: {
    items: T[];
    onChange: (index: number, text: string) => void;
    placeholder: string;
}) {
    if (!items || items.length === 0) return <EmptyEdit />;
    return (
        <div className="space-y-2">
            {items.map((h, i) => (
                <div key={h.id ?? i} className="bg-stone-50 rounded-xl p-3">
                    <EditTextarea value={h.text} onChange={(v) => onChange(i, v)} placeholder={placeholder} />
                </div>
            ))}
        </div>
    );
}

function EditBeliefList({
    items,
    onChange,
}: {
    items: BeliefNode[];
    onChange: (index: number, text: string) => void;
}) {
    if (!items || items.length === 0) return <EmptyEdit />;
    return (
        <div className="space-y-2">
            {items.map((b, i) => (
                <div key={b.id ?? i} className="bg-stone-50 rounded-xl p-3">
                    <EditTextarea value={b.text} onChange={(v) => onChange(i, v)} placeholder="Belief…" />
                </div>
            ))}
        </div>
    );
}

function EditInput({
    value,
    onChange,
    placeholder,
    small,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    small?: boolean;
}) {
    return (
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full ${small ? "text-sm" : "text-sm"} text-stone-700 font-light bg-white border border-stone-200 rounded-lg px-3 py-2 focus:outline-none focus:border-stone-400 focus:ring-1 focus:ring-stone-200 transition-colors`}
        />
    );
}

function EditTextarea({
    value,
    onChange,
    placeholder,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
}) {
    return (
        <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={2}
            className="w-full text-sm text-stone-700 font-light leading-relaxed bg-white border border-stone-200 rounded-lg px-3 py-2 resize-y focus:outline-none focus:border-stone-400 focus:ring-1 focus:ring-stone-200 transition-colors"
        />
    );
}
