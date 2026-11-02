"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import type { CaseConceptualization } from "../../../../lib/types/api";
import { FormulationView } from "./FormulationView";

function formatGeneratedAt(raw?: string): string {
    if (!raw) return "Unknown date";
    try {
        return format(parseISO(raw), "MMM d, yyyy · h:mm a");
    } catch {
        return raw;
    }
}

/**
 * Slice 08 — version history. Lists versions newest-first; each row expands to
 * show that version's full formulation read-only. Prior versions are retained
 * (accepted revisions create new versions rather than delete-then-create).
 */
export function VersionHistory({
    versions,
    currentVersion,
}: {
    versions: CaseConceptualization[];
    currentVersion?: number;
}) {
    const [expanded, setExpanded] = useState<number | null>(null);

    if (!versions || versions.length === 0) {
        return <p className="text-sm text-stone-400 font-light py-6 text-center">No version history yet.</p>;
    }

    return (
        <div className="space-y-3">
            {versions.map((v, i) => {
                const isCurrent = currentVersion != null ? v.version === currentVersion : i === 0;
                const isOpen = expanded === i;
                return (
                    <div key={`${v.version}-${i}`} className="rounded-2xl border border-stone-100 bg-white shadow-subtle overflow-hidden">
                        <button
                            onClick={() => setExpanded(isOpen ? null : i)}
                            className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-stone-50/60 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-500 text-[10px] font-medium uppercase tracking-widest">
                                    v{v.version}
                                </span>
                                {isCurrent && (
                                    <span className="px-2 py-0.5 rounded-md bg-sage-light text-sage-text text-[10px] font-medium uppercase tracking-widest">
                                        Current
                                    </span>
                                )}
                                <span className="px-2 py-0.5 rounded-md bg-sand-light text-sand-text text-[10px] font-medium uppercase tracking-widest">
                                    {v.status === "therapist_reviewed" ? "Reviewed" : "AI Draft"}
                                </span>
                                <span className="text-xs text-stone-400 font-light">{formatGeneratedAt(v.generated_at)}</span>
                            </div>
                            <span className={`material-symbols-outlined text-[18px] text-stone-300 transition-transform ${isOpen ? "rotate-180" : ""}`}>
                                expand_more
                            </span>
                        </button>
                        {isOpen && (
                            <div className="px-5 pb-5 pt-1 border-t border-stone-50">
                                <FormulationView concept={v} />
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
