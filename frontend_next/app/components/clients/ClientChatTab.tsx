"use client";

import { useEffect, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { clientsService } from "../../../lib/api/clients";
import type { ClientChatMessage, ClientChatResponse } from "../../../lib/types/api";

interface ChatEntry extends ClientChatMessage {
    sources?: ClientChatResponse["sources"];
}

const SUGGESTED_QUESTIONS = [
    "Summarize this client's progress so far",
    "What themes came up in the last session?",
    "Has there been any mention of risk indicators?",
    "What homework or goals were discussed recently?",
];

export function ClientChatTab({ clientId, clientName }: { clientId: string; clientName?: string }) {
    const [messages, setMessages] = useState<ChatEntry[]>([]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, [messages, isLoading]);

    const sendMessage = async (text: string) => {
        const question = text.trim();
        if (!question || isLoading) return;

        const history: ClientChatMessage[] = [
            ...messages.map(({ role, content }) => ({ role, content })),
            { role: "user", content: question },
        ];
        setMessages((prev) => [...prev, { role: "user", content: question }]);
        setInput("");
        setError(null);
        setIsLoading(true);

        try {
            const res = await clientsService.chatAboutClient(clientId, history);
            setMessages((prev) => [
                ...prev,
                { role: "assistant", content: res.answer, sources: res.sources },
            ]);
        } catch (err: any) {
            setError(err.message || "Failed to get a response. Please try again.");
            // Roll back the unanswered user message so retry doesn't duplicate it
            setMessages((prev) => prev.slice(0, -1));
            setInput(question);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex flex-col h-[600px]">
            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto pr-2 space-y-6">
                {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center px-4">
                        <div className="size-16 bg-stone-50 rounded-full flex items-center justify-center mb-6 text-stone-300">
                            <span className="material-symbols-outlined text-[32px] font-light">forum</span>
                        </div>
                        <h3 className="text-lg font-medium text-stone-600 mb-2">
                            Ask about {clientName || "this client"}
                        </h3>
                        <p className="text-stone-400 font-light text-sm max-w-[340px] mb-8">
                            Answers are grounded in this client&apos;s session transcripts and clinical memory.
                        </p>
                        <div className="flex flex-wrap justify-center gap-2 max-w-[480px]">
                            {SUGGESTED_QUESTIONS.map((q) => (
                                <button
                                    key={q}
                                    onClick={() => sendMessage(q)}
                                    className="px-4 py-2 bg-stone-50 hover:bg-stone-100 text-stone-600 text-xs font-medium rounded-full border border-stone-100 transition-colors"
                                >
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    messages.map((msg, i) => (
                        <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[85%] ${msg.role === "user" ? "order-1" : ""}`}>
                                <div
                                    className={`rounded-2xl px-5 py-3.5 text-sm leading-relaxed whitespace-pre-wrap ${msg.role === "user"
                                        ? "bg-stone-800 text-stone-50 rounded-br-md"
                                        : "bg-stone-50 text-stone-700 font-light rounded-bl-md border border-stone-100"
                                        }`}
                                >
                                    {msg.content}
                                </div>
                                {msg.role === "assistant" && msg.sources && (
                                    <SourcesLine sources={msg.sources} />
                                )}
                            </div>
                        </div>
                    ))
                )}

                {isLoading && (
                    <div className="flex justify-start">
                        <div className="bg-stone-50 border border-stone-100 rounded-2xl rounded-bl-md px-5 py-3.5 flex items-center gap-2 text-stone-400 text-sm">
                            <span className="material-symbols-outlined text-[18px] animate-spin">sync</span>
                            Reviewing the record...
                        </div>
                    </div>
                )}
            </div>

            {/* Error */}
            {error && (
                <div className="mt-3 bg-red-50 border border-red-100 text-red-600 text-xs rounded-xl px-4 py-2.5 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px]">error</span>
                    {error}
                </div>
            )}

            {/* Input */}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage(input);
                }}
                className="mt-4 pt-4 border-t border-stone-100"
            >
                <div className="flex items-end gap-3">
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                sendMessage(input);
                            }
                        }}
                        rows={1}
                        placeholder="Ask a question about this client..."
                        className="flex-1 resize-none bg-stone-50 border border-stone-100 rounded-xl px-4 py-3 text-sm text-stone-700 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-200 focus:bg-white transition-all max-h-32"
                    />
                    <button
                        type="submit"
                        disabled={!input.trim() || isLoading}
                        className="p-3 bg-stone-800 text-stone-50 rounded-xl shadow-subtle hover:bg-stone-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
                        aria-label="Send message"
                    >
                        <span className="material-symbols-outlined text-[20px] font-light">send</span>
                    </button>
                </div>
                <p className="text-[10px] text-stone-300 mt-2 text-center">
                    AI-generated from session records — verify before clinical use.
                </p>
            </form>
        </div>
    );
}

function SourcesLine({ sources }: { sources: ClientChatResponse["sources"] }) {
    const parts: string[] = [];
    if (sources.memories_used > 0) {
        parts.push(`${sources.memories_used} ${sources.memories_used === 1 ? "memory" : "memories"}`);
    }
    if (sources.transcript_sessions.length > 0) {
        const dates = sources.transcript_sessions
            .map((s) => {
                try {
                    return s.session_date ? format(parseISO(s.session_date), "MMM d") : null;
                } catch {
                    return s.session_date;
                }
            })
            .filter(Boolean);
        parts.push(
            `${sources.transcript_sessions.length} ${sources.transcript_sessions.length === 1 ? "transcript" : "transcripts"}${dates.length ? ` (${dates.join(", ")})` : ""}`
        );
    }
    if (parts.length === 0) return null;
    return (
        <div className="flex items-center gap-1.5 mt-1.5 px-2 text-[10px] text-stone-400 uppercase tracking-wider">
            <span className="material-symbols-outlined text-[12px]">fact_check</span>
            Grounded in {parts.join(" · ")}
        </div>
    );
}
