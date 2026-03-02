"use client";

import Image from "next/image";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { sessionsService, Session } from "../lib/api";

export default function Page() {
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");

  // New Session Form State
  const [clientName, setClientName] = useState("");
  const [sessionDate, setSessionDate] = useState("");
  const [sessionTime, setSessionTime] = useState("");
  const [notes, setNotes] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    async function fetchSessions() {
      try {
        const response = await sessionsService.listSessions();
        setSessions(response.sessions || []);
      } catch (error) {
        console.error("Failed to fetch sessions:", error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchSessions();
  }, []);

  const handleCreateSession = async () => {
    if (!clientName.trim()) {
      return; // Could add better validation later
    }
    setIsCreating(true);
    try {
      let combinedDate: string | undefined = undefined;
      if (sessionDate && sessionTime) {
        combinedDate = new Date(`${sessionDate}T${sessionTime}`).toISOString();
      } else if (sessionDate) {
        combinedDate = new Date(`${sessionDate}T00:00`).toISOString();
      }
      const data = {
        client_name: clientName,
        notes: notes || undefined,
        session_date: combinedDate
      };

      const response = await sessionsService.createSession(data);
      if (response && response.session && response.session._id) {
        router.push(`/session?id=${response.session._id}`);
      }
    } catch (error) {
      console.error("Failed to create session:", error);
    } finally {
      setIsCreating(false);
    }
  };

  const statusMap: Record<string, string> = {
    upcoming: "created",
    completed: "completed",
    archived: "archived",
  };

  const filteredSessions = useMemo(() => {
    let result = sessions;

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (s) =>
          s.client_name.toLowerCase().includes(q) ||
          (s.notes && s.notes.toLowerCase().includes(q))
      );
    }

    // Tab filter
    if (activeFilter !== "all") {
      const mappedStatus = statusMap[activeFilter];
      if (mappedStatus) {
        result = result.filter((s) => s.status === mappedStatus);
      }
    }

    return result;
  }, [sessions, searchQuery, activeFilter]);

  return (
    <>
      <header className="flex items-center justify-between whitespace-nowrap bg-warm-white/80 backdrop-blur-md px-10 py-6 sticky top-0 z-50 border-b border-stone-100/50">
        <div className="flex items-center gap-12">
          <div className="flex items-center gap-3">
            <div className="size-9 bg-stone-100 rounded-xl flex items-center justify-center text-stone-600">
              <span className="material-symbols-outlined text-[20px] font-light">spa</span>
            </div>
            <h2 className="text-stone-700 text-lg font-medium tracking-tight">EmpathySpace</h2>
          </div>
          <nav className="hidden md:flex items-center gap-8">
            <a className="text-stone-800 text-sm font-medium border-b border-stone-800 pb-0.5" href="#">Dashboard</a>
            <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Patients</a>
            <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Schedule</a>
            <a className="text-stone-400 hover:text-stone-600 text-sm font-medium transition-colors pb-0.5" href="#">Settings</a>
          </nav>
        </div>
        <div className="flex items-center gap-6">
          <button className="relative p-2 text-stone-400 hover:text-stone-600 transition-colors rounded-full hover:bg-stone-50">
            <span className="material-symbols-outlined font-light text-[22px]">notifications</span>
            <span className="absolute top-2.5 right-2.5 size-1.5 bg-stone-400 rounded-full ring-2 ring-white"></span>
          </button>
          <div className="bg-center bg-no-repeat aspect-square bg-cover rounded-full size-9 ring-2 ring-stone-50 cursor-pointer shadow-sm" style={{ backgroundImage: 'url("https://lh3.googleusercontent.com/aida-public/AB6AXuBwB-z_WnHtHMJ0xilGfDGUIJ-RB2rMVu8LKc4gYax4EotUb7ecZPlcnwApHLNJyMuBziqXU7Sr8jixCLvk6DFV-bAo7xr_kpcKfIqvo-cBQ5A4MKhLKIY9h9YT6GIMKesSX5URTUnhcURsLebghuD-KWJEfTJAPFhLTbPh3luFI3w5VWjiESf6DSGU1Frs1TdOOvfvZ6mkVf4eDMh8sf1YjaHQmRFEU1-zLixSNl4ln3YIdruwaSyHNRaq7CWofOIl6IosOMA0CA")' }}></div>
        </div>
      </header>
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-10 py-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-16">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest font-medium text-stone-400 mb-3">
              <span>Overview</span>
              <span className="text-stone-300">/</span>
              <span className="text-stone-600">Sessions</span>
            </div>
            <h1 className="text-4xl font-light text-stone-800 tracking-tight mb-2">Therapy Sessions</h1>
            <p className="text-stone-500 font-light text-lg">Your peaceful space for clinical management.</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative group">
              <span className="material-symbols-outlined absolute left-4 top-3 text-stone-400 text-[20px] font-light">search</span>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-12 pr-6 py-2.5 bg-white border-none rounded-xl text-sm text-stone-600 focus:ring-1 focus:ring-stone-200 focus:bg-stone-50 w-72 shadow-subtle placeholder:text-stone-300 placeholder:font-light transition-all"
                placeholder="Search patient or notes..."
                type="text"
              />
            </div>
            <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 px-6 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all duration-300">
              <span className="material-symbols-outlined text-[18px] font-light">add</span>
              New Session
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          <div className="bg-white rounded-2xl p-8 shadow-subtle flex items-start justify-between group hover:shadow-floating transition-all duration-500 cursor-default">
            <div className="flex flex-col h-full justify-between gap-6">
              <div>
                <p className="text-[11px] font-semibold tracking-widest text-stone-400 uppercase mb-2">Total Sessions</p>
                <h3 className="text-4xl font-light text-stone-800">{sessions.length}</h3>
              </div>
              <p className="text-xs text-stone-500 flex items-center gap-2">
                <span className="text-sand-text bg-sand-light px-2 py-0.5 rounded-full flex items-center gap-1">
                  Action needed
                </span>
              </p>
            </div>
            <div className="p-4 bg-stone-50 rounded-full text-stone-400 group-hover:bg-sand-light group-hover:text-sand-text transition-colors">
              <span className="material-symbols-outlined font-light">edit_note</span>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-subtle flex items-start justify-between group hover:shadow-floating transition-all duration-500 cursor-default">
            <div className="flex flex-col h-full justify-between gap-6">
              <div>
                <p className="text-[11px] font-semibold tracking-widest text-stone-400 uppercase mb-2">Active Patients</p>
                <h3 className="text-4xl font-light text-stone-800">42</h3>
              </div>
              <p className="text-xs text-stone-500 font-light mt-auto">Total active this month</p>
            </div>
            <div className="p-4 bg-stone-50 rounded-full text-stone-400 group-hover:bg-stone-100 group-hover:text-stone-600 transition-colors">
              <span className="material-symbols-outlined font-light">group</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-8 mb-10 border-b border-stone-100 pb-1">
          {(["all", "upcoming", "completed", "archived"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveFilter(tab)}
              className={`pb-4 text-sm font-medium transition-colors border-b ${activeFilter === tab
                ? "text-stone-800 border-stone-800"
                : "text-stone-400 hover:text-stone-600 border-transparent"
                }`}
            >
              {tab === "all" ? "All Sessions" : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {isLoading ? (
            <div className="col-span-full py-12 text-center text-stone-400">Loading sessions...</div>
          ) : filteredSessions.length === 0 ? (
            <div className="col-span-full py-12 text-center text-stone-400">
              {sessions.length === 0 ? "No sessions found." : "No sessions match your search."}
            </div>
          ) : (
            filteredSessions.map((session) => (
              <div key={session._id} className="bg-white rounded-2xl shadow-subtle p-8 flex flex-col justify-between hover:shadow-floating transition-all duration-500 border border-transparent hover:border-stone-50">
                <div className="mb-8">
                  <div className="flex items-start justify-between mb-6">
                    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-medium uppercase tracking-wide ${session.status === 'completed'
                      ? 'bg-blue-mist text-blue-text'
                      : session.status === 'transcribed'
                        ? 'bg-sage-light text-sage-text'
                        : 'bg-sand-light text-sand-text'
                      }`}>
                      {session.status || 'Pending'}
                    </span>
                    <div className="size-10 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center text-sm font-medium">
                      {session.client_name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <h3 className="text-xl font-medium text-stone-800 mb-3">{session.client_name}</h3>
                  <div className="flex flex-col gap-2 mb-8 text-sm text-stone-500 font-light">
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-[16px] text-stone-300">calendar_today</span>
                      <span>{session.session_date ? format(parseISO(session.session_date), 'MMM dd, yyyy') : 'No Date'}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-[16px] text-stone-300">schedule</span>
                      <span>{session.session_date ? format(parseISO(session.session_date), 'hh:mm a') : 'TBD'}</span>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <p className="text-[10px] font-bold text-stone-300 uppercase tracking-widest">Notes</p>
                    <p className="text-sm text-stone-600 leading-relaxed font-light line-clamp-2">
                      {session.notes || 'No session notes provided.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-6 border-t border-stone-50">
                  <div className="flex items-center gap-2">
                    {session.status === 'completed' ? (
                      <>
                        <span className="material-symbols-outlined text-[18px] text-blue-text/60">check_circle</span>
                        <span className="text-xs text-stone-400 font-light">Finalized</span>
                      </>
                    ) : session.status === 'transcribed' ? (
                      <>
                        <span className="material-symbols-outlined text-[18px] text-stone-300">auto_awesome</span>
                        <span className="text-xs text-stone-400 font-light">AI Processed</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[18px] text-sand-text/60">mic_off</span>
                        <span className="text-xs text-stone-400 font-light">No Audio</span>
                      </>
                    )}
                  </div>
                  <Link href={`/session?id=${session._id}`} className="text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors flex items-center gap-2 group px-3 py-1.5 rounded-lg hover:bg-stone-50">
                    {session.status === 'completed' ? 'View' : session.status === 'transcribed' ? 'Review' : 'Upload'}
                    <span className={`material-symbols-outlined text-[16px] font-light group-hover:translate-x-0.5 transition-transform`}>
                      {session.status === 'completed' ? 'description' : session.status === 'transcribed' ? 'arrow_forward' : 'upload'}
                    </span>
                  </Link>
                </div>
              </div>
            ))
          )}
          <div onClick={() => setIsModalOpen(true)} className="bg-stone-50/50 rounded-2xl border border-stone-100 p-8 flex flex-col items-center justify-center hover:bg-white hover:shadow-subtle transition-all duration-300 cursor-pointer min-h-[420px] group">
            <div className="size-14 rounded-full bg-white shadow-sm flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <span className="material-symbols-outlined text-stone-400 text-[26px] font-light">add</span>
            </div>
            <h3 className="text-lg font-medium text-stone-600 mb-2">Schedule Session</h3>
            <p className="text-sm text-stone-400 text-center font-light max-w-[200px]">Add a new appointment for an existing or new client</p>
          </div>
        </div>
        <div className="mt-12 flex items-center justify-between border-t border-stone-100 pt-8">
          <p className="text-xs text-stone-400 font-light">Showing <span className="font-medium text-stone-600">{filteredSessions.length > 0 ? 1 : 0}-{filteredSessions.length}</span> of <span className="font-medium text-stone-600">{sessions.length}</span> sessions</p>
          <div className="flex items-center gap-3">
            <button className="p-2 rounded-lg bg-white text-stone-300 hover:text-stone-600 hover:shadow-subtle disabled:opacity-50 disabled:cursor-not-allowed transition-all" disabled>
              <span className="material-symbols-outlined text-[20px] font-light">chevron_left</span>
            </button>
            <button className="p-2 rounded-lg bg-white text-stone-500 hover:text-stone-800 shadow-subtle hover:shadow-floating transition-all">
              <span className="material-symbols-outlined text-[20px] font-light">chevron_right</span>
            </button>
          </div>
        </div>
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={() => setIsModalOpen(false)}></div>
          <div className="relative w-full max-w-xl bg-warm-neutral rounded-2xl shadow-float overflow-hidden transform transition-all scale-100 opacity-100 border border-white/60">
            <div className="px-8 pt-8 pb-4 flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-serif text-slate-800 tracking-tight">New Session</h3>
                <p className="text-sm text-slate-500 mt-1 font-light">Let&apos;s get the details ready.</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-black/5 bg-transparent">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="px-8 pb-8 pt-2">
              <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Who is this session for?</label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <span className="material-symbols-outlined text-sage-green text-[22px]">person_search</span>
                  </div>
                  <input
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                    placeholder="Type patient name..."
                    type="text"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">When?</label>
                  <div className="space-y-3">
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-3 top-2.5 text-sage-green text-[18px]">calendar_today</span>
                      <input
                        value={sessionDate}
                        onChange={(e) => setSessionDate(e.target.value)}
                        className="block w-full pl-10 pr-3 py-2 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                        type="date"
                      />
                    </div>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-3 top-2.5 text-sage-green text-[18px]">schedule</span>
                      <input
                        value={sessionTime}
                        onChange={(e) => setSessionTime(e.target.value)}
                        className="block w-full pl-10 pr-3 py-2 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                        type="time"
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">How?</label>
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
              <div className="relative">
                <details className="group">
                  <summary className="flex items-center gap-2 cursor-pointer text-sm text-slate-500 font-medium hover:text-sage-green transition-colors select-none list-none mb-2">
                    <span className="material-symbols-outlined text-[20px] transition-transform group-open:rotate-90">chevron_right</span>
                    Add Pre-Session Notes (Optional)
                  </summary>
                  <div className="mt-2 pl-2 border-l-2 border-slate-100 ml-2.5">
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="block w-full px-4 py-3 bg-white border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/30 shadow-sm resize-none"
                      placeholder="Jot down any initial thoughts or focus areas for this session..."
                      rows={3}></textarea>
                  </div>
                </details>
              </div>
            </div>
            <div className="px-8 py-5 bg-white border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-sm font-medium text-slate-500 hover:text-slate-800 px-5 py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                disabled={isCreating}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateSession}
                disabled={isCreating || !clientName.trim()}
                className="flex items-center gap-2 bg-sage-green hover:bg-[#7a9186] text-white text-sm font-medium px-8 py-2.5 rounded-xl shadow-md hover:shadow-lg transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>{isCreating ? "Starting..." : "Start Session"}</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
