import { useState, useEffect } from "react";
import type { SessionCreateRequest, Client } from "../../../lib/types/api";

interface SessionFormProps {
    clients: Client[];
    preselectedClientId?: string;
    preselectedClientName?: string;
    onSubmit: (data: SessionCreateRequest) => Promise<void>;
    onCancel: () => void;
    isLoading?: boolean;
}

export function SessionForm({ clients, preselectedClientId, preselectedClientName, onSubmit, onCancel, isLoading }: SessionFormProps) {
    // If we have a preselected client and they aren't in the list (or the list is empty right now), 
    // we still want to show their name if provided.
    const [selectedClientId, setSelectedClientId] = useState(preselectedClientId || "");
    const [clientNameInput, setClientNameInput] = useState(preselectedClientName || "");

    const [sessionDate, setSessionDate] = useState(() => {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    });

    const [sessionTime, setSessionTime] = useState(() => {
        const now = new Date();
        const minutes = Math.ceil(now.getMinutes() / 15) * 15;
        now.setMinutes(minutes);
        const hh = String(now.getHours()).padStart(2, '0');
        const minStr = String(now.getMinutes()).padStart(2, '0');
        return `${hh}:${minStr}`;
    });

    const [notes, setNotes] = useState("");
    const [error, setError] = useState("");
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        let finalClientName = clientNameInput.trim();
        let finalClientId = selectedClientId || undefined;

        // If user typed a name that matches an existing client, link it
        if (!finalClientId && finalClientName) {
            const matchedClient = clients.find(c => c.name.toLowerCase() === finalClientName.toLowerCase());
            if (matchedClient) {
                finalClientId = matchedClient.id;
            }
        }

        // If user selected a client from dropdown, force the name
        if (finalClientId) {
            const matchedClient = clients.find(c => c.id === finalClientId);
            if (matchedClient) {
                finalClientName = matchedClient.name;
            }
        }

        if (!finalClientName) {
            setError("Patient name is required.");
            return;
        }

        try {
            let combinedDate: string | undefined = undefined;
            if (sessionDate && sessionTime) {
                combinedDate = new Date(`${sessionDate}T${sessionTime}`).toISOString();
            } else if (sessionDate) {
                combinedDate = new Date(`${sessionDate}T00:00`).toISOString();
            }

            await onSubmit({
                client_name: finalClientName,
                client_id: finalClientId,
                session_date: combinedDate,
                notes: notes.trim() || undefined,
            });
        } catch (err: any) {
            setError(err.message || "An error occurred while starting the session.");
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="px-6 pb-6 sm:px-8 sm:pb-8 pt-2 overflow-y-auto flex-1">
                {error && (
                    <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-xl text-sm border border-red-100 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        {error}
                    </div>
                )}

                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">Who is this session for?</p>

                    {preselectedClientId ? (
                        <div className="flex items-center gap-3 p-4 bg-sage-light/30 border border-sage-green/20 rounded-xl">
                            <div className="size-10 rounded-full bg-white text-sage-text flex items-center justify-center text-sm font-medium shadow-sm">
                                {preselectedClientName
                                    ? preselectedClientName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
                                    : <span className="material-symbols-outlined text-[20px]">person</span>}
                            </div>
                            <div>
                                <h4 className="text-sm font-medium text-slate-800">{preselectedClientName || 'Patient'}</h4>
                                <p className="text-xs text-sage-text font-light">Patient profile linked automatically</p>
                            </div>
                        </div>
                    ) : (
                        <div className="relative group">
                            <label htmlFor="session-client" className="block text-xs font-medium text-slate-600 mb-1.5">Patient <span className="text-red-500" aria-hidden="true">*</span></label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">person_search</span>
                            </div>
                            <input
                                id="session-client"
                                value={clientNameInput}
                                onChange={(e) => {
                                    setClientNameInput(e.target.value);
                                    setSelectedClientId(""); // Type new name -> clear specific ID constraint
                                }}
                                list="patients-list"
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="Search or type new patient name…"
                                required
                                aria-required="true"
                                type="text"
                                autoComplete="off"
                            />
                            <datalist id="patients-list">
                                {clients.map(c => (
                                    <option key={c.id} value={c.name} />
                                ))}
                            </datalist>
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">When?</p>
                        <div className="space-y-3">
                            <div className="relative">
                                <span className="material-symbols-outlined absolute left-3 top-2.5 text-sage-green text-[18px]">calendar_today</span>
                                <input
                                    value={sessionDate}
                                    onChange={(e) => setSessionDate(e.target.value)}
                                    aria-label="Session date"
                                    className="block w-full pl-10 pr-3 py-2 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    type="date"
                                    required
                                />
                            </div>
                            <div className="relative">
                                <span className="material-symbols-outlined absolute left-3 top-2.5 text-sage-green text-[18px]">schedule</span>
                                <input
                                    value={sessionTime}
                                    onChange={(e) => setSessionTime(e.target.value)}
                                    aria-label="Session time"
                                    className="block w-full pl-10 pr-3 py-2 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    type="time"
                                    required
                                />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">How?</p>
                        <div className="space-y-2 flex-1 flex flex-col justify-center">
                            <label className="relative flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all bg-sage-soft/60 border border-transparent hover:border-sage-green/30">
                                <input defaultChecked className="size-4 text-sage-green border-gray-300 focus:ring-sage-green" name="session_type" type="radio" />
                                <span className="text-sm font-medium text-slate-700">Telehealth</span>
                                <span className="material-symbols-outlined text-sage-green ml-auto text-[18px]">videocam</span>
                            </label>
                            <label className="relative flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all hover:bg-slate-50 border border-transparent">
                                <input className="size-4 text-sage-green border-gray-300 focus:ring-sage-green" name="session_type" type="radio" />
                                <span className="text-sm font-medium text-slate-600">In-Person</span>
                                <span className="material-symbols-outlined text-slate-400 ml-auto text-[18px]">person</span>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="relative bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-2">
                    <details className="group" open>
                        <summary className="flex items-center gap-2 cursor-pointer text-sm text-slate-500 font-medium hover:text-sage-green transition-colors select-none list-none mb-2">
                            <span className="material-symbols-outlined text-[20px] transition-transform group-open:rotate-90">chevron_right</span>
                            Add Pre-Session Notes (Optional)
                        </summary>
                        <div className="mt-2 pl-2 border-l-2 border-slate-100 ml-2.5">
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                className="block w-full px-4 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/30 resize-none transition-colors"
                                placeholder="Jot down any initial thoughts or focus areas for this session..."
                                rows={3}></textarea>
                        </div>
                    </details>
                </div>
            </div>

            <div className="px-6 py-4 sm:px-8 sm:py-5 bg-white border-t border-slate-100 flex items-center justify-end gap-3 mt-auto">
                <button
                    type="button"
                    onClick={onCancel}
                    className="text-sm font-medium text-slate-500 hover:text-slate-800 px-5 py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                    disabled={isLoading}
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    disabled={isLoading || (!preselectedClientId && !clientNameInput.trim())}
                    className="flex items-center justify-center gap-2 bg-stone-800 hover:bg-stone-700 text-stone-50 text-sm font-medium whitespace-nowrap px-8 py-2.5 rounded-xl shadow-subtle hover:shadow-floating transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <span>{isLoading ? "Starting..." : "Start Session"}</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </button>
            </div>
        </form>
    );
}
