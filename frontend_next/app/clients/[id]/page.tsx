"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { clientsService } from "../../../lib/api/clients";
import { sessionsService } from "../../../lib/api/sessions";
import type { Client, Session, SessionCreateRequest } from "../../../lib/types/api";
import { SessionForm } from "../../components/clients/SessionForm";

export default function ClientProfilePage({ params }: { params: Promise<{ id: string }> }) {
    const router = useRouter();
    const resolvedParams = use(params);
    const clientId = resolvedParams.id;

    const [client, setClient] = useState<Client | null>(null);
    const [sessions, setSessions] = useState<Session[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
    const [isCreatingSession, setIsCreatingSession] = useState(false);

    useEffect(() => {
        async function loadClientData() {
            try {
                setIsLoading(true);
                const [clientData, sessionsData] = await Promise.all([
                    clientsService.fetchClientDetails(clientId),
                    clientsService.fetchClientSessions(clientId).catch(() => []) // Fallback in case they have no sessions
                ]);
                setClient(clientData);
                setSessions(sessionsData);
            } catch (err: any) {
                setError(err.message || "Failed to load patient profile.");
            } finally {
                setIsLoading(false);
            }
        }

        loadClientData();
    }, [clientId]);

    const handleCreateSession = async (data: SessionCreateRequest) => {
        setIsCreatingSession(true);
        try {
            const response = await sessionsService.createSession(data);
            if (response && response.session && response.session._id) {
                router.push(`/session?id=${response.session._id}`);
            }
        } catch (error) {
            console.error("Failed to create session:", error);
            throw error;
        } finally {
            setIsCreatingSession(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex-1 w-full max-w-[1400px] mx-auto px-10 py-12 flex items-center justify-center min-h-[50vh]">
                <div className="flex flex-col items-center gap-4 text-stone-400">
                    <span className="material-symbols-outlined text-[32px] animate-spin">sync</span>
                    <p>Loading patient profile...</p>
                </div>
            </div>
        );
    }

    if (error || !client) {
        return (
            <div className="flex-1 w-full max-w-[1400px] mx-auto px-10 py-12 flex flex-col items-center justify-center min-h-[50vh] text-center">
                <span className="material-symbols-outlined text-[48px] text-red-300 mb-4">error</span>
                <h2 className="text-2xl font-medium text-stone-800 mb-2">Patient Not Found</h2>
                <p className="text-stone-500 mb-8">{error || "The requested patient profile could not be loaded."}</p>
                <Link href="/" className="px-6 py-2.5 bg-stone-100 text-stone-600 rounded-xl hover:bg-stone-200 transition-colors font-medium">
                    Return to Directory
                </Link>
            </div>
        );
    }

    return (
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 md:px-10 py-8 md:py-12 flex flex-col gap-8">
            {/* Header / Breadcrumbs */}
            <div className="flex items-center gap-4">
                <Link href="/" className="p-2 rounded-xl bg-white text-stone-400 hover:text-stone-700 hover:shadow-subtle transition-all flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px] font-light">arrow_back</span>
                </Link>
                <div>
                    <div className="flex items-center gap-2 text-xs uppercase tracking-widest font-medium text-stone-400 mb-1">
                        <Link href="/" className="hover:text-stone-600 transition-colors">Directory</Link>
                        <span className="text-stone-300">/</span>
                        <span className="text-stone-600">Profile</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

                {/* Left Column: Client Profile Card */}
                <div className="lg:col-span-4 flex flex-col gap-6 sticky top-[100px]">
                    <div className="bg-white rounded-3xl p-8 shadow-subtle border border-stone-100">
                        <div className="flex flex-col items-center text-center pb-8 border-b border-stone-100 mb-8">
                            <div className="size-24 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center text-3xl font-light mb-6 shadow-sm">
                                {client.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                            </div>
                            <h1 className="text-3xl font-light text-stone-800 tracking-tight mb-3">{client.name}</h1>
                            <span className={`inline-flex items-center px-4 py-1.5 rounded-full text-xs font-medium uppercase tracking-widest ${client.status === 'active'
                                ? 'bg-sage-light text-sage-text'
                                : 'bg-sand-light text-sand-text'
                                }`}>
                                {client.status || 'Active'}
                            </span>
                        </div>

                        <div className="space-y-6">
                            <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-4">Contact Details</h3>

                            <div className="flex items-center gap-4 text-stone-600">
                                <div className="size-10 rounded-full bg-stone-50 flex items-center justify-center text-stone-400">
                                    <span className="material-symbols-outlined text-[20px] font-light">phone</span>
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-xs text-stone-400 font-medium mb-0.5">Phone</span>
                                    <span className="font-light">{client.phone}</span>
                                </div>
                            </div>

                            <div className="flex items-center gap-4 text-stone-600">
                                <div className="size-10 rounded-full bg-stone-50 flex items-center justify-center text-stone-400">
                                    <span className="material-symbols-outlined text-[20px] font-light">mail</span>
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-xs text-stone-400 font-medium mb-0.5">Email</span>
                                    <span className="font-light">{client.email || <span className="text-stone-300 italic">Not provided</span>}</span>
                                </div>
                            </div>

                            <div className="flex items-center gap-4 text-stone-600">
                                <div className="size-10 rounded-full bg-stone-50 flex items-center justify-center text-stone-400">
                                    <span className="material-symbols-outlined text-[20px] font-light">cake</span>
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-xs text-stone-400 font-medium mb-0.5">Date of Birth</span>
                                    <span className="font-light">{client.date_of_birth ? format(parseISO(client.date_of_birth), 'MMMM d, yyyy') : <span className="text-stone-300 italic">Not provided</span>}</span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-10 pt-8 border-t border-stone-100 flex items-center justify-between opacity-50">
                            <p className="text-[10px] text-stone-400 uppercase tracking-widest">Added {client.created_at ? format(parseISO(client.created_at), 'MMM yyyy') : ''}</p>
                            <button className="p-2 text-stone-400 hover:text-stone-600 transition-colors rounded-lg hover:bg-stone-50">
                                <span className="material-symbols-outlined text-[18px]">edit</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right Column: Sessions Timeline */}
                <div className="lg:col-span-8 flex flex-col gap-6">
                    <div className="bg-white rounded-3xl p-8 md:p-10 shadow-subtle border border-stone-100 min-h-[600px]">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 pb-6 border-b border-stone-100">
                            <div>
                                <h2 className="text-2xl font-light text-stone-800 mb-2">Session History</h2>
                                <p className="text-stone-500 font-light text-sm">Review past clinical notes and transcripts.</p>
                            </div>
                            <button onClick={() => setIsSessionModalOpen(true)} className="flex items-center justify-center gap-2 px-5 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all transform active:scale-95">
                                <span className="material-symbols-outlined text-[18px] font-light">add</span>
                                Log Session
                            </button>
                        </div>

                        {sessions.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-center border-2 border-dashed border-stone-100 rounded-2xl bg-stone-50/50">
                                <div className="size-16 bg-white rounded-full shadow-sm flex items-center justify-center mb-6 text-stone-300">
                                    <span className="material-symbols-outlined text-[32px] font-light">folder_open</span>
                                </div>
                                <h3 className="text-lg font-medium text-stone-600 mb-2">No Sessions Yet</h3>
                                <p className="text-stone-400 font-light text-sm max-w-[250px]">
                                    Click &quot;Log Session&quot; to record your first appointment with this patient.
                                </p>
                            </div>
                        ) : (
                            <div className="relative pl-6 md:pl-8 border-l border-stone-100 space-y-12">
                                {sessions.map((session, index) => (
                                    <div key={session._id} className="relative">
                                        {/* Timeline Dot */}
                                        <div className="absolute -left-[30px] md:-left-[38px] top-1 rounded-full p-1 bg-white border border-stone-100 shadow-sm">
                                            <div className={`size-3 rounded-full ${session.status === 'completed' ? 'bg-blue-300' : session.status === 'transcribed' ? 'bg-sage-green' : 'bg-stone-300'}`}></div>
                                        </div>

                                        <div className="bg-stone-50 hover:bg-white rounded-2xl p-6 transition-all duration-300 border border-transparent hover:border-stone-100 hover:shadow-subtle group">
                                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-4">
                                                <div>
                                                    <div className="flex items-center gap-3 mb-2">
                                                        <h4 className="text-lg font-medium text-stone-800">
                                                            {session.session_date ? format(parseISO(session.session_date), 'MMMM d, yyyy') : 'No Date Logged'}
                                                        </h4>
                                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest ${session.status === 'completed'
                                                            ? 'bg-blue-mist text-blue-text'
                                                            : session.status === 'transcribed'
                                                                ? 'bg-sage-light text-sage-text'
                                                                : 'bg-sand-light text-sand-text'
                                                            }`}>
                                                            {session.status || 'Pending'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-stone-400 text-xs font-light">
                                                        <span className="material-symbols-outlined text-[14px]">schedule</span>
                                                        <span>{session.session_date ? format(parseISO(session.session_date), 'h:mm a') : 'TBD'}</span>
                                                    </div>
                                                </div>
                                                <Link
                                                    href={`/session?id=${session._id}`}
                                                    className="inline-flex items-center gap-2 px-4 py-2 bg-white lg:bg-transparent border lg:border-none border-stone-200 text-sm font-medium text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
                                                >
                                                    {session.status === 'completed' ? 'View Details' : 'Open Workspace'}
                                                    <span className={`material-symbols-outlined text-[16px] font-light group-hover:translate-x-0.5 transition-transform`}>
                                                        arrow_forward
                                                    </span>
                                                </Link>
                                            </div>

                                            {session.notes && (
                                                <div className="mt-4 pt-4 border-t border-stone-200">
                                                    <p className="text-sm text-stone-500 font-light leading-relaxed line-clamp-3">
                                                        {session.notes}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

            </div>

            {isSessionModalOpen && client && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={() => setIsSessionModalOpen(false)}></div>
                    <div className="relative w-full max-w-xl bg-warm-neutral rounded-2xl shadow-float overflow-hidden transform transition-all scale-100 opacity-100 border border-white/60 flex flex-col max-h-[90vh]">
                        <div className="px-8 pt-8 pb-4 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="text-2xl font-serif text-slate-800 tracking-tight">New Session</h3>
                                <p className="text-sm text-slate-500 mt-1 font-light">Let&apos;s get the details ready.</p>
                            </div>
                            <button onClick={() => setIsSessionModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-black/5 bg-transparent">
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        <SessionForm
                            clients={[client]}
                            preselectedClientId={client.id}
                            preselectedClientName={client.name}
                            onSubmit={handleCreateSession}
                            onCancel={() => setIsSessionModalOpen(false)}
                            isLoading={isCreatingSession}
                        />
                    </div>
                </div>
            )}
        </main>
    )
}
