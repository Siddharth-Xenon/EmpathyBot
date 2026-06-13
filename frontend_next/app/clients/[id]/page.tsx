"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { clientsService } from "../../../lib/api/clients";
import { sessionsService } from "../../../lib/api/sessions";
import type { Client, Session, SessionCreateRequest, ClientCreateRequest, PreSessionBrief } from "../../../lib/types/api";
import { SessionForm } from "../../components/clients/SessionForm";
import { ClientForm } from "../../components/clients/ClientForm";
import { ClientMemoryTab } from "../../components/clients/ClientMemoryTab";
import { ClientChatTab } from "../../components/clients/ClientChatTab";
import PreSessionBriefCard, { PreSessionBriefSkeleton } from "../../components/session/PreSessionBriefCard";

const RISK_FLAG_LABELS: Record<string, { label: string; color: string }> = {
    SI: { label: "Suicidal Ideation", color: "bg-red-50 text-red-700 border-red-200" },
    SH: { label: "Self-Harm", color: "bg-orange-50 text-orange-700 border-orange-200" },
    abuse_history: { label: "Abuse History", color: "bg-amber-50 text-amber-700 border-amber-200" },
    substance_use: { label: "Substance Use", color: "bg-yellow-50 text-yellow-700 border-yellow-200" },
};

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
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [brief, setBrief] = useState<PreSessionBrief | null>(null);
    const [briefLoading, setBriefLoading] = useState(false);
    const [briefRefreshing, setBriefRefreshing] = useState(false);
    const [showArchived, setShowArchived] = useState(false);
    const [archiveBusyId, setArchiveBusyId] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"sessions" | "memory" | "chat">("sessions");

    useEffect(() => {
        async function loadClientData() {
            try {
                setIsLoading(true);
                const [clientData, sessionsData] = await Promise.all([
                    clientsService.fetchClientDetails(clientId),
                    clientsService.fetchClientSessions(clientId, showArchived).catch(() => [])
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [clientId]);

    const refreshSessions = async (includeArchived: boolean) => {
        try {
            const sessionsData = await clientsService.fetchClientSessions(clientId, includeArchived);
            setSessions(sessionsData);
        } catch { /* keep current list on failure */ }
    };

    const handleToggleArchived = async () => {
        const next = !showArchived;
        setShowArchived(next);
        await refreshSessions(next);
    };

    const handleArchiveSession = async (sessionId: string) => {
        if (archiveBusyId) return;
        setArchiveBusyId(sessionId);
        try {
            await sessionsService.archiveSession(sessionId);
            await refreshSessions(showArchived);
        } catch (error) {
            console.error("Failed to archive session:", error);
        } finally {
            setArchiveBusyId(null);
        }
    };

    const handleRestoreSession = async (sessionId: string) => {
        if (archiveBusyId) return;
        setArchiveBusyId(sessionId);
        try {
            await sessionsService.restoreSession(sessionId);
            await refreshSessions(showArchived);
        } catch (error) {
            console.error("Failed to restore session:", error);
        } finally {
            setArchiveBusyId(null);
        }
    };

    useEffect(() => {
        if (!clientId) return;
        setBriefLoading(true);
        clientsService.getPreSessionBrief(clientId)
            .then((res) => setBrief(res?.brief ?? null))
            .catch(() => {})
            .finally(() => setBriefLoading(false));
    }, [clientId]);

    const handleRefreshBrief = async () => {
        if (!clientId || briefRefreshing) return;
        setBriefRefreshing(true);
        try {
            const res = await clientsService.getPreSessionBrief(clientId, true);
            setBrief(res?.brief ?? null);
        } catch { /* silent */ }
        finally { setBriefRefreshing(false); }
    };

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

    const handleUpdateClient = async (data: ClientCreateRequest) => {
        setIsUpdating(true);
        try {
            await clientsService.updateClient(clientId, data);
            const updated = await clientsService.fetchClientDetails(clientId);
            setClient(updated);
            setIsEditModalOpen(false);
        } catch (error) {
            console.error("Failed to update client:", error);
            throw error;
        } finally {
            setIsUpdating(false);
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

    const hasRiskFlags = client.risk_flags && client.risk_flags.length > 0;

    return (
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 md:px-10 py-8 md:py-12 flex flex-col gap-8">
            {/* Risk Flag Banner */}
            {hasRiskFlags && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl px-6 py-4 flex items-start gap-3">
                    <span className="material-symbols-outlined text-amber-600 text-[24px] mt-0.5 shrink-0">warning</span>
                    <div>
                        <p className="text-sm font-semibold text-amber-800">Documented Risk History</p>
                        <p className="text-sm text-amber-700 mt-0.5">
                            {client.risk_flags!.map(f => RISK_FLAG_LABELS[f]?.label || f).join(", ")}
                        </p>
                    </div>
                </div>
            )}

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
                <div className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-[100px] lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto">
                    <div className="bg-white rounded-3xl p-5 md:p-8 shadow-subtle border border-stone-100">
                        <div className="flex flex-col items-center text-center pb-8 border-b border-stone-100 mb-8">
                            <div className="size-24 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center text-3xl font-light mb-6 shadow-sm">
                                {client.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                            </div>
                            <h1 className="text-3xl font-light text-stone-800 tracking-tight mb-2">{client.name}</h1>
                            {client.pronouns && <p className="text-xs text-stone-400 mb-3">{client.pronouns}</p>}
                            <span className={`inline-flex items-center px-4 py-1.5 rounded-full text-xs font-medium uppercase tracking-widest ${client.status === 'active'
                                ? 'bg-sage-light text-sage-text'
                                : 'bg-sand-light text-sand-text'
                                }`}>
                                {client.status || 'Active'}
                            </span>
                        </div>

                        {/* Contact Details */}
                        <div className="space-y-6 mb-8">
                            <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-4">Contact Details</h3>
                            <ProfileField icon="phone" label="Phone" value={client.phone} />
                            <ProfileField icon="mail" label="Email" value={client.email} />
                            <ProfileField icon="cake" label="Date of Birth" value={client.date_of_birth ? format(parseISO(client.date_of_birth), 'MMMM d, yyyy') : undefined} />
                            {client.gender && <ProfileField icon="wc" label="Gender" value={client.gender.replace('_', '-')} />}
                        </div>

                        {/* Clinical Profile */}
                        {(client.diagnosis?.length || client.treatment_modality) && (
                            <div className="space-y-4 pt-6 border-t border-stone-100 mb-8">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-4">Clinical Profile</h3>
                                {client.diagnosis && client.diagnosis.length > 0 && (
                                    <div className="mb-3">
                                        <span className="text-xs text-stone-400 font-medium block mb-2">Diagnosis</span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {client.diagnosis.map((d, i) => (
                                                <span key={i} className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium border border-blue-100">{d}</span>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {client.treatment_modality && (
                                    <ProfileField icon="psychology" label="Treatment" value={client.treatment_modality} />
                                )}
                            </div>
                        )}

                        {/* Medications */}
                        {client.medications && client.medications.length > 0 && (
                            <div className="space-y-3 pt-6 border-t border-stone-100 mb-8">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Medications</h3>
                                {client.medications.map((med, i) => (
                                    <div key={i} className="flex items-center gap-3 text-sm">
                                        <span className="material-symbols-outlined text-[16px] text-stone-300">medication</span>
                                        <span className="text-stone-700 font-medium">{med.name}</span>
                                        {med.dosage && <span className="text-stone-400 text-xs">({med.dosage})</span>}
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Risk Flags */}
                        {hasRiskFlags && (
                            <div className="space-y-3 pt-6 border-t border-stone-100 mb-8">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-amber-600 mb-3">Risk Flags</h3>
                                <div className="flex flex-wrap gap-2">
                                    {client.risk_flags!.map(flag => {
                                        const meta = RISK_FLAG_LABELS[flag] || { label: flag, color: "bg-stone-100 text-stone-600 border-stone-200" };
                                        return (
                                            <span key={flag} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border ${meta.color}`}>
                                                <span className="material-symbols-outlined text-[14px]">warning</span>
                                                {meta.label}
                                            </span>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Emergency Contact */}
                        {client.emergency_contact && client.emergency_contact.name && (
                            <div className="space-y-3 pt-6 border-t border-stone-100 mb-8">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Emergency Contact</h3>
                                <div className="bg-stone-50 rounded-xl p-4 space-y-1.5">
                                    <p className="text-sm font-medium text-stone-700">{client.emergency_contact.name}</p>
                                    <p className="text-xs text-stone-500">{client.emergency_contact.phone}</p>
                                    {client.emergency_contact.relationship && (
                                        <p className="text-xs text-stone-400 italic">{client.emergency_contact.relationship}</p>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Admin fields */}
                        {(client.referral_source || client.insurance_reference) && (
                            <div className="space-y-4 pt-6 border-t border-stone-100 mb-6">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Administrative</h3>
                                {client.referral_source && <ProfileField icon="link" label="Referral" value={client.referral_source} />}
                                {client.insurance_reference && <ProfileField icon="receipt_long" label="Insurance" value={client.insurance_reference} />}
                            </div>
                        )}

                        {/* Intake Notes */}
                        {client.intake_notes && (
                            <div className="pt-6 border-t border-stone-100 mb-6">
                                <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Intake Notes</h3>
                                <p className="text-sm text-stone-600 leading-relaxed font-light">{client.intake_notes}</p>
                            </div>
                        )}

                        <div className="mt-6 pt-6 border-t border-stone-100 flex items-center justify-between">
                            <p className="text-[10px] text-stone-400 uppercase tracking-widest">Added {client.created_at ? format(parseISO(client.created_at), 'MMM yyyy') : ''}</p>
                            <button onClick={() => setIsEditModalOpen(true)} className="p-2 text-stone-400 hover:text-stone-600 transition-colors rounded-lg hover:bg-stone-50 flex items-center gap-1.5 text-xs font-medium">
                                <span className="material-symbols-outlined text-[18px]">edit</span>
                                Edit
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right Column: Sessions Timeline & Brief */}
                <div className="lg:col-span-8 flex flex-col gap-6">
                    
                    {/* Pre-Session Brief Section */}
                    {briefLoading ? (
                        <PreSessionBriefSkeleton />
                    ) : brief ? (
                        <PreSessionBriefCard
                            brief={brief}
                            onRefresh={handleRefreshBrief}
                            isRefreshing={briefRefreshing}
                        />
                    ) : (
                        <div className="bg-white border border-stone-100 rounded-2xl p-6 shadow-subtle flex items-start gap-4">
                            <div className="bg-sand-light text-sand-text rounded-full p-3 mt-1 flex-shrink-0">
                                <span className="material-symbols-outlined font-light text-[22px]">auto_awesome</span>
                            </div>
                            <div>
                                <h3 className="text-lg font-medium text-stone-800 mb-1">Pre-Session Brief</h3>
                                <p className="text-sm font-light text-stone-500 leading-relaxed max-w-xl">
                                    Patient brief and historical insights will be available and automatically generated after the first session is completed.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Session History / Clinical Memory Container */}
                    <div className="bg-white rounded-3xl p-5 md:p-8 lg:p-10 shadow-subtle border border-stone-100 min-h-[600px]">
                        <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4 mb-10 pb-6 border-b border-stone-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <TabButton
                                    label="Session History"
                                    icon="history"
                                    active={activeTab === "sessions"}
                                    onClick={() => setActiveTab("sessions")}
                                />
                                <TabButton
                                    label="Clinical Memory"
                                    icon="psychology"
                                    active={activeTab === "memory"}
                                    onClick={() => setActiveTab("memory")}
                                />
                                <TabButton
                                    label="Ask AI"
                                    icon="forum"
                                    active={activeTab === "chat"}
                                    onClick={() => setActiveTab("chat")}
                                />
                            </div>
                            {activeTab === "sessions" && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        onClick={handleToggleArchived}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-lg transition-all whitespace-nowrap ${showArchived
                                            ? 'bg-stone-100 text-stone-700 border border-stone-200'
                                            : 'bg-white text-stone-400 border border-stone-100 hover:text-stone-600 hover:border-stone-200'
                                            }`}
                                        title={showArchived ? "Hide archived sessions" : "Show archived sessions"}
                                    >
                                        <span className="material-symbols-outlined text-[16px] font-light">inventory_2</span>
                                        {showArchived ? 'Hide Archived' : 'Show Archived'}
                                    </button>
                                    <button onClick={() => setIsSessionModalOpen(true)} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-stone-800 text-stone-50 text-[13px] font-medium whitespace-nowrap rounded-lg shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all transform active:scale-95">
                                        <span className="material-symbols-outlined text-[16px] font-light">add</span>
                                        Log Session
                                    </button>
                                </div>
                            )}
                        </div>

                        {activeTab === "chat" ? (
                            <ClientChatTab clientId={clientId} clientName={client.name} />
                        ) : activeTab === "memory" ? (
                            <ClientMemoryTab clientId={clientId} />
                        ) : sessions.length === 0 ? (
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
                                {sessions.map((session) => (
                                    <div key={session._id} className="relative">
                                        <div className="absolute -left-[30px] md:-left-[38px] top-1 rounded-full p-1 bg-white border border-stone-100 shadow-sm">
                                            <div className={`size-3 rounded-full ${session.is_archived ? 'bg-stone-200' : session.status === 'completed' ? 'bg-blue-300' : session.status === 'transcribed' ? 'bg-sage-green' : 'bg-stone-300'}`}></div>
                                        </div>
                                        <div className={`rounded-2xl p-6 transition-all duration-300 border group ${session.is_archived
                                            ? 'bg-stone-50/50 border-dashed border-stone-200 opacity-70 hover:opacity-100'
                                            : 'bg-stone-50 hover:bg-white border-transparent hover:border-stone-100 hover:shadow-subtle'
                                            }`}>
                                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-4">
                                                <div>
                                                    <div className="flex items-center gap-3 mb-2">
                                                        <h4 className="text-lg font-medium text-stone-800">
                                                            {session.session_date ? format(parseISO(session.session_date), 'MMMM d, yyyy') : 'No Date Logged'}
                                                        </h4>
                                                        {session.is_archived ? (
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest bg-stone-100 text-stone-500 border border-stone-200">
                                                                <span className="material-symbols-outlined text-[12px]">inventory_2</span>
                                                                Archived
                                                            </span>
                                                        ) : (
                                                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-widest ${session.status === 'completed'
                                                                ? 'bg-blue-mist text-blue-text'
                                                                : session.status === 'transcribed'
                                                                    ? 'bg-sage-light text-sage-text'
                                                                    : 'bg-sand-light text-sand-text'
                                                                }`}>
                                                                {session.status || 'Pending'}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2 text-stone-400 text-xs font-light">
                                                        <span className="material-symbols-outlined text-[14px]">schedule</span>
                                                        <span>{session.session_date ? format(parseISO(session.session_date), 'h:mm a') : 'TBD'}</span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    {session.is_archived ? (
                                                        <button
                                                            onClick={() => handleRestoreSession(session._id)}
                                                            disabled={archiveBusyId === session._id}
                                                            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-stone-200 text-sm font-medium text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors disabled:opacity-50 disabled:cursor-wait"
                                                        >
                                                            <span className="material-symbols-outlined text-[16px] font-light">restore</span>
                                                            {archiveBusyId === session._id ? 'Restoring…' : 'Restore'}
                                                        </button>
                                                    ) : (
                                                        <>
                                                            <button
                                                                onClick={() => handleArchiveSession(session._id)}
                                                                disabled={archiveBusyId === session._id}
                                                                className="p-2 text-stone-300 hover:text-stone-600 rounded-lg hover:bg-stone-100 transition-colors disabled:opacity-50 disabled:cursor-wait opacity-0 group-hover:opacity-100 focus:opacity-100"
                                                                title="Archive session"
                                                            >
                                                                <span className="material-symbols-outlined text-[18px] font-light">
                                                                    {archiveBusyId === session._id ? 'hourglass_empty' : 'archive'}
                                                                </span>
                                                            </button>
                                                            <Link
                                                                href={`/session?id=${session._id}`}
                                                                className="inline-flex items-center gap-2 px-4 py-2 bg-white lg:bg-transparent border lg:border-none border-stone-200 text-sm font-medium text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
                                                            >
                                                                {session.status === 'completed' ? 'View Details' : 'Open Workspace'}
                                                                <span className="material-symbols-outlined text-[16px] font-light group-hover:translate-x-0.5 transition-transform">
                                                                    arrow_forward
                                                                </span>
                                                            </Link>
                                                        </>
                                                    )}
                                                </div>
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

            {/* Session Modal */}
            {isSessionModalOpen && client && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={() => setIsSessionModalOpen(false)}></div>
                    <div className="relative w-full max-w-xl bg-warm-neutral rounded-2xl shadow-float overflow-hidden transform transition-all scale-100 opacity-100 border border-white/60 flex flex-col max-h-[85svh]">
                        <div className="px-6 pt-6 sm:px-8 sm:pt-8 pb-4 flex items-center justify-between shrink-0">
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

            {/* Edit Profile Modal */}
            {isEditModalOpen && client && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={() => setIsEditModalOpen(false)}></div>
                    <div className="relative w-full max-w-2xl bg-warm-neutral rounded-2xl shadow-float overflow-hidden transform transition-all scale-100 opacity-100 border border-white/60 flex flex-col max-h-[85svh]">
                        <div className="px-6 pt-6 sm:px-8 sm:pt-8 pb-4 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="text-2xl font-serif text-slate-800 tracking-tight">Edit Profile</h3>
                                <p className="text-sm text-slate-500 mt-1 font-light">Update {client.name}&apos;s clinical record.</p>
                            </div>
                            <button onClick={() => setIsEditModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-black/5 bg-transparent">
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>
                        <ClientForm
                            initialData={client}
                            onSubmit={handleUpdateClient}
                            onCancel={() => setIsEditModalOpen(false)}
                            isLoading={isUpdating}
                        />
                    </div>
                </div>
            )}
        </main>
    )
}

function TabButton({ label, icon, active, onClick }: { label: string; icon: string; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all whitespace-nowrap ${active
                ? "bg-stone-800 text-stone-50 shadow-subtle"
                : "text-stone-400 hover:text-stone-600 hover:bg-stone-50"
                }`}
        >
            <span className="material-symbols-outlined text-[16px] font-light">{icon}</span>
            {label}
        </button>
    );
}

function ProfileField({ icon, label, value }: { icon: string; label: string; value?: string | null }) {
    return (
        <div className="flex items-center gap-4 text-stone-600">
            <div className="size-10 rounded-full bg-stone-50 flex items-center justify-center text-stone-400">
                <span className="material-symbols-outlined text-[20px] font-light">{icon}</span>
            </div>
            <div className="flex flex-col">
                <span className="text-xs text-stone-400 font-medium mb-0.5">{label}</span>
                <span className="font-light">{value || <span className="text-stone-300 italic">Not provided</span>}</span>
            </div>
        </div>
    );
}
