"use client";

import { useState } from "react";

// Keywords that flag a memory as risk-relevant (SI/SH/abuse), mirroring the
// risk flag banner styling on the client profile.
const RISK_PATTERN = /\b(suicid\w*|self.?harm|kill\w* (him|her|them|my)self|abuse\w*|assault\w*|overdose)\b/i;

function formatCategory(category: string): string {
    return category
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
}

interface MemoryCardProps {
    text: string;
    categories?: string[] | null;
    /** Relevance score (0–1) shown only in search mode */
    score?: number;
    /** True when the therapist has corrected this memory */
    edited?: boolean;
    onSave: (newText: string) => Promise<void>;
    onDelete: () => Promise<void>;
}

export function MemoryCard({ text, categories, score, edited, onSave, onDelete }: MemoryCardProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState(text);
    const [isSaving, setIsSaving] = useState(false);
    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    const isRiskRelevant = RISK_PATTERN.test(text);

    const handleSave = async () => {
        const trimmed = draft.trim();
        if (!trimmed || trimmed === text) {
            setIsEditing(false);
            setDraft(text);
            return;
        }
        setIsSaving(true);
        setActionError(null);
        try {
            await onSave(trimmed);
            setIsEditing(false);
        } catch {
            setActionError("Couldn't save the correction. Please try again.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        setIsDeleting(true);
        setActionError(null);
        try {
            await onDelete();
        } catch {
            setActionError("Couldn't remove this memory. Please try again.");
            setIsDeleting(false);
            setIsConfirmingDelete(false);
        }
    };

    return (
        <div
            className={`group rounded-2xl border p-4 transition-all ${isRiskRelevant
                ? "bg-amber-50/60 border-amber-200"
                : "bg-stone-50 border-transparent hover:border-stone-150 hover:bg-white hover:shadow-subtle"
                }`}
        >
            {isEditing ? (
                <div className="flex flex-col gap-3">
                    <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        rows={3}
                        autoFocus
                        className="w-full text-sm text-stone-700 font-light leading-relaxed bg-white border border-stone-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-stone-300 resize-y"
                    />
                    <div className="flex items-center gap-2 justify-end">
                        <button
                            onClick={() => { setIsEditing(false); setDraft(text); setActionError(null); }}
                            disabled={isSaving}
                            className="px-3 py-1.5 text-xs font-medium text-stone-500 hover:text-stone-700 rounded-lg hover:bg-stone-100 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={isSaving || !draft.trim()}
                            className="px-4 py-1.5 text-xs font-medium bg-stone-800 text-stone-50 rounded-lg hover:bg-stone-700 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                        >
                            {isSaving && <span className="material-symbols-outlined text-[14px] animate-spin">sync</span>}
                            Save correction
                        </button>
                    </div>
                </div>
            ) : (
                <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                        <p className="text-sm text-stone-700 font-light leading-relaxed">{text}</p>
                        <div className="flex items-center flex-wrap gap-2 mt-2.5">
                            {isRiskRelevant && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-wider bg-amber-100 text-amber-700">
                                    <span className="material-symbols-outlined text-[12px]">warning</span>
                                    Risk
                                </span>
                            )}
                            {(categories ?? []).map((cat) => (
                                <span key={cat} className="px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-wider bg-stone-100 text-stone-500">
                                    {formatCategory(cat)}
                                </span>
                            ))}
                            {edited && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-sage-text">
                                    <span className="material-symbols-outlined text-[12px]">verified</span>
                                    Corrected by you
                                </span>
                            )}
                            {typeof score === "number" && (
                                <span className="flex items-center gap-1.5 text-[10px] text-stone-400">
                                    <span className="w-12 h-1 rounded-full bg-stone-200 overflow-hidden">
                                        <span className="block h-full bg-sage-green" style={{ width: `${Math.round(score * 100)}%` }} />
                                    </span>
                                    {Math.round(score * 100)}% match
                                </span>
                            )}
                        </div>
                        {actionError && <p className="text-xs text-red-500 mt-2">{actionError}</p>}
                    </div>

                    {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-stone-500 mr-1 hidden sm:inline">Remove?</span>
                            <button
                                onClick={handleDelete}
                                disabled={isDeleting}
                                className="px-2.5 py-1 text-xs font-medium bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100 transition-colors flex items-center gap-1"
                            >
                                {isDeleting && <span className="material-symbols-outlined text-[12px] animate-spin">sync</span>}
                                Yes
                            </button>
                            <button
                                onClick={() => setIsConfirmingDelete(false)}
                                disabled={isDeleting}
                                className="px-2.5 py-1 text-xs font-medium text-stone-500 rounded-lg hover:bg-stone-100 transition-colors"
                            >
                                No
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                                onClick={() => setIsEditing(true)}
                                title="Correct this memory"
                                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-100 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[16px]">edit</span>
                            </button>
                            <button
                                onClick={() => setIsConfirmingDelete(true)}
                                title="Remove this memory"
                                className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
