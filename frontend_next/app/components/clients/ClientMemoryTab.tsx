"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { clientsService } from "../../../lib/api/clients";
import type { ClientMemory, ClientMemorySearchResult } from "../../../lib/types/api";
import { MemoryCard } from "./MemoryCard";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 400;

function formatCategory(category: string): string {
    return category
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
}

/** mem0 stores session_date as "2026-04-13 05:00:00" — normalize for parseISO. */
function parseSessionDate(raw?: string): Date | null {
    if (!raw) return null;
    try {
        const parsed = parseISO(raw.replace(" ", "T"));
        return isNaN(parsed.getTime()) ? null : parsed;
    } catch {
        return null;
    }
}

function wasEdited(memory: ClientMemory): boolean {
    // Set by the backend when the therapist corrects a memory; mem0's own
    // consolidation also bumps updated_at, so timestamps can't be trusted.
    return memory.metadata?.edited_by_therapist === true;
}

interface SessionGroup {
    sessionId: string | null;
    sessionDate: Date | null;
    memories: ClientMemory[];
}

function groupBySession(memories: ClientMemory[]): SessionGroup[] {
    const groups = new Map<string, SessionGroup>();
    for (const memory of memories) {
        const sessionId = memory.metadata?.session_id ?? null;
        const key = sessionId ?? "__no_session__";
        if (!groups.has(key)) {
            groups.set(key, {
                sessionId,
                sessionDate: parseSessionDate(memory.metadata?.session_date),
                memories: [],
            });
        }
        groups.get(key)!.memories.push(memory);
    }
    return Array.from(groups.values()).sort((a, b) => {
        const ta = a.sessionDate?.getTime() ?? 0;
        const tb = b.sessionDate?.getTime() ?? 0;
        return tb - ta;
    });
}

export function ClientMemoryTab({ clientId }: { clientId: string }) {
    const [memories, setMemories] = useState<ClientMemory[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isMemoryDisabled, setIsMemoryDisabled] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [page, setPage] = useState(1);
    const [isLoadingMore, setIsLoadingMore] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<ClientMemorySearchResult[] | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [activeCategory, setActiveCategory] = useState<string | null>(null);
    const [editedIds, setEditedIds] = useState<Set<string>>(new Set());

    const [isClearAllOpen, setIsClearAllOpen] = useState(false);
    const [isClearingAll, setIsClearingAll] = useState(false);

    const loadMemories = useCallback(async () => {
        setIsLoading(true);
        setLoadError(null);
        setIsMemoryDisabled(false);
        try {
            const data = await clientsService.fetchClientMemories(clientId, 1, PAGE_SIZE);
            setMemories(data);
            setPage(1);
            setHasMore(data.length === PAGE_SIZE);
        } catch (err: any) {
            if (err?.status === 503) {
                setIsMemoryDisabled(true);
            } else {
                setLoadError("Couldn't load memories right now.");
            }
        } finally {
            setIsLoading(false);
        }
    }, [clientId]);

    useEffect(() => {
        loadMemories();
    }, [loadMemories]);

    // Debounced semantic search
    useEffect(() => {
        if (searchTimer.current) clearTimeout(searchTimer.current);
        const query = searchQuery.trim();
        if (query.length < 2) {
            setSearchResults(null);
            setIsSearching(false);
            return;
        }
        setIsSearching(true);
        searchTimer.current = setTimeout(async () => {
            try {
                const results = await clientsService.searchClientMemories(clientId, query);
                setSearchResults(results);
            } catch {
                setSearchResults([]);
            } finally {
                setIsSearching(false);
            }
        }, SEARCH_DEBOUNCE_MS);
        return () => {
            if (searchTimer.current) clearTimeout(searchTimer.current);
        };
    }, [searchQuery, clientId]);

    const handleLoadMore = async () => {
        setIsLoadingMore(true);
        try {
            const nextPage = page + 1;
            const data = await clientsService.fetchClientMemories(clientId, nextPage, PAGE_SIZE);
            setMemories((prev) => [...prev, ...data]);
            setPage(nextPage);
            setHasMore(data.length === PAGE_SIZE);
        } catch { /* keep current list */ }
        finally { setIsLoadingMore(false); }
    };

    const handleSaveMemory = async (memoryId: string, newText: string) => {
        await clientsService.updateClientMemory(clientId, memoryId, newText);
        setMemories((prev) => prev.map((m) => (m.id === memoryId ? { ...m, memory: newText } : m)));
        setSearchResults((prev) => prev ? prev.map((m) => (m.id === memoryId ? { ...m, memory: newText } : m)) : prev);
        setEditedIds((prev) => new Set(prev).add(memoryId));
    };

    const handleDeleteMemory = async (memoryId: string) => {
        await clientsService.deleteClientMemory(clientId, memoryId);
        setMemories((prev) => prev.filter((m) => m.id !== memoryId));
        setSearchResults((prev) => prev ? prev.filter((m) => m.id !== memoryId) : prev);
    };

    const handleClearAll = async () => {
        setIsClearingAll(true);
        try {
            await clientsService.deleteAllClientMemories(clientId);
            setMemories([]);
            setSearchResults(null);
            setSearchQuery("");
            setIsClearAllOpen(false);
        } catch { /* leave modal open so the action can be retried */ }
        finally { setIsClearingAll(false); }
    };

    const availableCategories = useMemo(() => {
        const counts = new Map<string, number>();
        for (const m of memories) {
            for (const cat of m.categories ?? []) {
                counts.set(cat, (counts.get(cat) ?? 0) + 1);
            }
        }
        return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    }, [memories]);

    const filteredMemories = useMemo(() => {
        if (!activeCategory) return memories;
        return memories.filter((m) => (m.categories ?? []).includes(activeCategory));
    }, [memories, activeCategory]);

    const sessionGroups = useMemo(() => groupBySession(filteredMemories), [filteredMemories]);

    const isSearchMode = searchQuery.trim().length >= 2;

    // ---- Render states -----------------------------------------------------

    if (isLoading) {
        return (
            <div className="space-y-4 animate-pulse py-4">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-20 bg-stone-100 rounded-2xl" />
                ))}
            </div>
        );
    }

    if (isMemoryDisabled) {
        return (
            <EmptyState
                icon="memory"
                title="Memory is not enabled"
                body="Memory features are not enabled for this workspace, so there's nothing to review here."
            />
        );
    }

    if (loadError) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-center">
                <span className="material-symbols-outlined text-[40px] text-red-300 mb-4">error</span>
                <p className="text-stone-500 font-light mb-6">{loadError}</p>
                <button
                    onClick={loadMemories}
                    className="px-5 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl hover:bg-stone-700 transition-colors"
                >
                    Try again
                </button>
            </div>
        );
    }

    if (memories.length === 0) {
        return (
            <EmptyState
                icon="psychology"
                title="No memories yet"
                body="As you transcribe sessions, the assistant automatically remembers clinically relevant facts about this client. They'll appear here for you to review and correct."
            />
        );
    }

    return (
        <div className="flex flex-col gap-6">
            {/* Explainer + overflow actions */}
            <div className="flex items-start justify-between gap-4">
                <p className="text-sm text-stone-500 font-light leading-relaxed max-w-2xl">
                    Everything the assistant has learned about this client from session transcripts.
                    These facts shape pre-session briefs and generated notes — correct or remove anything inaccurate.
                </p>
                <button
                    onClick={() => setIsClearAllOpen(true)}
                    title="Clear all memories"
                    className="p-2 text-stone-300 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                >
                    <span className="material-symbols-outlined text-[18px]">delete_sweep</span>
                </button>
            </div>

            {/* Search bar */}
            <div className="relative">
                <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-stone-300 text-[20px]">
                    {isSearching ? "sync" : "search"}
                </span>
                <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder='Ask about this client — e.g. "when did she first mention her ex?"'
                    className="w-full pl-12 pr-10 py-3.5 bg-stone-50 border border-stone-100 rounded-2xl text-sm text-stone-700 font-light placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-stone-200 focus:bg-white transition-all"
                />
                {searchQuery && (
                    <button
                        onClick={() => setSearchQuery("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-stone-300 hover:text-stone-500 rounded-full transition-colors"
                    >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                )}
            </div>

            {isSearchMode ? (
                /* ---- Search results: flat, ranked by relevance ---- */
                <div className="flex flex-col gap-3">
                    {isSearching && searchResults === null ? (
                        <p className="text-sm text-stone-400 font-light py-8 text-center">Searching memories…</p>
                    ) : searchResults && searchResults.length > 0 ? (
                        searchResults.map((result) => (
                            <MemoryCard
                                key={result.id}
                                text={result.memory}
                                categories={result.categories}
                                score={result.score}
                                edited={editedIds.has(result.id) || result.metadata?.edited_by_therapist === true}
                                onSave={(text) => handleSaveMemory(result.id, text)}
                                onDelete={() => handleDeleteMemory(result.id)}
                            />
                        ))
                    ) : (
                        <p className="text-sm text-stone-400 font-light py-8 text-center">
                            No memories match your search.
                        </p>
                    )}
                </div>
            ) : (
                /* ---- Browse mode: category filter + session-grouped timeline ---- */
                <>
                    {availableCategories.length > 1 && (
                        <div className="flex items-center flex-wrap gap-2">
                            <FilterChip
                                label={`All (${memories.length})`}
                                active={activeCategory === null}
                                onClick={() => setActiveCategory(null)}
                            />
                            {availableCategories.map(([cat, count]) => (
                                <FilterChip
                                    key={cat}
                                    label={`${formatCategory(cat)} (${count})`}
                                    active={activeCategory === cat}
                                    onClick={() => setActiveCategory(activeCategory === cat ? null : cat)}
                                />
                            ))}
                        </div>
                    )}

                    <div className="flex flex-col gap-8">
                        {sessionGroups.map((group) => (
                            <div key={group.sessionId ?? "none"}>
                                <div className="flex items-center gap-3 mb-3">
                                    <span className="material-symbols-outlined text-[16px] text-stone-300">event</span>
                                    {group.sessionId ? (
                                        <Link
                                            href={`/session?id=${group.sessionId}`}
                                            className="text-xs font-semibold uppercase tracking-widest text-stone-400 hover:text-stone-700 transition-colors flex items-center gap-1.5 group/link"
                                        >
                                            {group.sessionDate ? `Session · ${format(group.sessionDate, "MMMM d, yyyy")}` : "Session"}
                                            <span className="material-symbols-outlined text-[14px] opacity-0 group-hover/link:opacity-100 transition-opacity">open_in_new</span>
                                        </Link>
                                    ) : (
                                        <span className="text-xs font-semibold uppercase tracking-widest text-stone-400">
                                            Earlier observations
                                        </span>
                                    )}
                                    <div className="flex-1 h-px bg-stone-100" />
                                </div>
                                <div className="flex flex-col gap-2.5">
                                    {group.memories.map((memory) => (
                                        <MemoryCard
                                            key={memory.id}
                                            text={memory.memory}
                                            categories={memory.categories}
                                            edited={editedIds.has(memory.id) || wasEdited(memory)}
                                            onSave={(text) => handleSaveMemory(memory.id, text)}
                                            onDelete={() => handleDeleteMemory(memory.id)}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                    {hasMore && (
                        <button
                            onClick={handleLoadMore}
                            disabled={isLoadingMore}
                            className="self-center px-6 py-2.5 text-sm font-medium text-stone-500 bg-stone-50 border border-stone-100 rounded-xl hover:bg-stone-100 transition-colors flex items-center gap-2"
                        >
                            {isLoadingMore && <span className="material-symbols-outlined text-[16px] animate-spin">sync</span>}
                            Load more
                        </button>
                    )}
                </>
            )}

            {/* Clear-all confirmation modal */}
            {isClearAllOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="absolute inset-0 glass-backdrop" onClick={() => !isClearingAll && setIsClearAllOpen(false)} />
                    <div className="relative w-full max-w-md bg-warm-neutral rounded-2xl shadow-float border border-white/60 p-6 sm:p-8">
                        <h3 className="text-xl font-serif text-slate-800 mb-2">Clear all memories?</h3>
                        <p className="text-sm text-slate-500 font-light leading-relaxed mb-6">
                            This permanently removes everything the assistant has learned about this client.
                            Future briefs and notes will no longer draw on this history. This cannot be undone.
                        </p>
                        <div className="flex items-center justify-end gap-3">
                            <button
                                onClick={() => setIsClearAllOpen(false)}
                                disabled={isClearingAll}
                                className="px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-700 rounded-xl hover:bg-black/5 transition-colors"
                            >
                                Keep memories
                            </button>
                            <button
                                onClick={handleClearAll}
                                disabled={isClearingAll}
                                className="px-5 py-2 text-sm font-medium bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors flex items-center gap-2 disabled:opacity-60"
                            >
                                {isClearingAll && <span className="material-symbols-outlined text-[16px] animate-spin">sync</span>}
                                Clear everything
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${active
                ? "bg-stone-800 text-stone-50"
                : "bg-stone-50 text-stone-500 border border-stone-100 hover:bg-stone-100"
                }`}
        >
            {label}
        </button>
    );
}

function EmptyState({ icon, title, body }: { icon: string; title: string; body: string }) {
    return (
        <div className="flex flex-col items-center justify-center py-20 text-center border-2 border-dashed border-stone-100 rounded-2xl bg-stone-50/50">
            <div className="size-16 bg-white rounded-full shadow-sm flex items-center justify-center mb-6 text-stone-300">
                <span className="material-symbols-outlined text-[32px] font-light">{icon}</span>
            </div>
            <h3 className="text-lg font-medium text-stone-600 mb-2">{title}</h3>
            <p className="text-stone-400 font-light text-sm max-w-[340px] leading-relaxed">{body}</p>
        </div>
    );
}
