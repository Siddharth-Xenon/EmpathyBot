"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { sessionsService } from "../lib/api/sessions";
import { clientsService } from "../lib/api/clients";
import { authService } from "../lib/api/auth";
import type { Client, ClientCreateRequest, SessionCreateRequest } from "../lib/types/api";
import { ClientForm } from "./components/clients/ClientForm";
import { SessionForm } from "./components/clients/SessionForm";

const statusMap: Record<string, string> = {
  active: "active",
  inactive: "inactive",
};

export default function Page() {
  const router = useRouter();
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");

  // Form State
  const [isCreatingClient, setIsCreatingClient] = useState(false);
  const [isCreatingSession, setIsCreatingSession] = useState(false);

  useEffect(() => {
    async function fetchClientsData() {
      try {
        const response = await clientsService.fetchClients();
        setClients(response || []);
      } catch (error) {
        console.error("Failed to fetch clients:", error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchClientsData();
  }, []);

  const handleCreateClient = async (data: ClientCreateRequest) => {
    setIsCreatingClient(true);
    try {
      const newClient = await clientsService.createClient(data);
      if (newClient) {
        setClients(prev => [newClient, ...prev]);
        setIsClientModalOpen(false);
      }
    } catch (error) {
      console.error("Failed to create client:", error);
      throw error; // Re-throw to be caught by the form
    } finally {
      setIsCreatingClient(false);
    }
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

  const filteredClients = useMemo(() => {
    let result = clients;

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone && c.phone.includes(q)) ||
          (c.email && c.email.toLowerCase().includes(q))
      );
    }

    // Tab filter
    if (activeFilter !== "all") {
      const mappedStatus = statusMap[activeFilter];
      if (mappedStatus) {
        result = result.filter((c) => c.status === mappedStatus);
      }
    }

    return result;
  }, [clients, searchQuery, activeFilter]);

  return (
    <>
      <header className="flex items-center justify-between whitespace-nowrap bg-warm-white/80 backdrop-blur-md px-6 py-4 md:px-10 md:py-6 sticky top-0 z-50 border-b border-stone-100/50">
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
          <button onClick={() => authService.logout()} title="Sign out" className="relative p-2 text-stone-400 hover:text-stone-600 transition-colors rounded-full hover:bg-stone-50">
            <span className="material-symbols-outlined font-light text-[22px]">logout</span>
          </button>
          <div className="bg-center bg-no-repeat aspect-square bg-cover rounded-full size-9 ring-2 ring-stone-50 cursor-pointer shadow-sm" style={{ backgroundImage: 'url("https://lh3.googleusercontent.com/aida-public/AB6AXuBwB-z_WnHtHMJ0xilGfDGUIJ-RB2rMVu8LKc4gYax4EotUb7ecZPlcnwApHLNJyMuBziqXU7Sr8jixCLvk6DFV-bAo7xr_kpcKfIqvo-cBQ5A4MKhLKIY9h9YT6GIMKesSX5URTUnhcURsLebghuD-KWJEfTJAPFhLTbPh3luFI3w5VWjiESf6DSGU1Frs1TdOOvfvZ6mkVf4eDMh8sf1YjaHQmRFEU1-zLixSNl4ln3YIdruwaSyHNRaq7CWofOIl6IosOMA0CA")' }}></div>
        </div>
      </header>
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 py-8 md:px-10 md:py-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 md:gap-8 mb-8 md:mb-16">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest font-medium text-stone-400 mb-3">
              <span>Overview</span>
              <span className="text-stone-300">/</span>
              <span className="text-stone-600">Patients</span>
            </div>
            <h1 className="text-4xl font-light text-stone-800 tracking-tight mb-2">Patient Directory</h1>
            <p className="text-stone-500 font-light text-lg">Your active patients and clinical records.</p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full lg:w-auto">
            <div className="relative group w-full sm:w-auto">
              <span className="material-symbols-outlined absolute left-4 top-3 text-stone-400 text-[20px] font-light">search</span>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-12 pr-6 py-2.5 bg-white border-none rounded-xl text-sm text-stone-600 focus:ring-1 focus:ring-stone-200 focus:bg-stone-50 w-full sm:w-72 shadow-subtle placeholder:text-stone-300 placeholder:font-light transition-all"
                placeholder="Search patient by name, phone..."
                type="text"
              />
            </div>
            <button onClick={() => setIsClientModalOpen(true)} className="flex items-center justify-center gap-2 px-6 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all duration-300 whitespace-nowrap">
              <span className="material-symbols-outlined text-[18px] font-light">add</span>
              New Patient
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 mb-8 md:mb-16">
          <div className="bg-white rounded-2xl p-8 shadow-subtle flex items-start justify-between group hover:shadow-floating transition-all duration-500 cursor-default">
            <div className="flex flex-col h-full justify-between gap-6">
              <div>
                <p className="text-[11px] font-semibold tracking-widest text-stone-400 uppercase mb-2">Total Patients</p>
                <h3 className="text-4xl font-light text-stone-800">{clients.length}</h3>
              </div>
              <p className="text-xs text-stone-500 flex items-center gap-2">
                <span className="text-sage-text bg-sage-light px-2 py-0.5 rounded-full flex items-center gap-1">
                  In Directory
                </span>
              </p>
            </div>
            <div className="p-4 bg-stone-50 rounded-full text-stone-400 group-hover:bg-sage-light group-hover:text-sage-text transition-colors">
              <span className="material-symbols-outlined font-light">group</span>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-subtle flex items-start justify-between group hover:shadow-floating transition-all duration-500 cursor-default">
            <div className="flex flex-col h-full justify-between gap-6">
              <div>
                <p className="text-[11px] font-semibold tracking-widest text-stone-400 uppercase mb-2">Active Patients</p>
                <h3 className="text-4xl font-light text-stone-800">{clients.filter((c) => c.status === 'active').length}</h3>
              </div>
              <p className="text-xs text-stone-500 font-light mt-auto">Currently active profiles</p>
            </div>
            <div className="p-4 bg-stone-50 rounded-full text-stone-400 group-hover:bg-stone-100 group-hover:text-stone-600 transition-colors">
              <span className="material-symbols-outlined font-light">verified_user</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-6 sm:gap-8 mb-10 border-b border-stone-100 pb-1 overflow-x-auto">
          {(["all", "active", "inactive"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveFilter(tab)}
              className={`pb-4 text-sm font-medium transition-colors border-b ${activeFilter === tab
                ? "text-stone-800 border-stone-800"
                : "text-stone-400 hover:text-stone-600 border-transparent"
                }`}
            >
              {tab === "all" ? "All Patients" : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {isLoading ? (
            <div className="col-span-full py-12 text-center text-stone-400">Loading patients...</div>
          ) : filteredClients.length === 0 ? (
            <div className="col-span-full py-12 text-center text-stone-400">
              {clients.length === 0 ? "No patients found." : "No patients match your search."}
            </div>
          ) : (
            filteredClients.map((client) => (
              <div key={client.id} className="bg-white rounded-2xl shadow-subtle p-8 flex flex-col justify-between hover:shadow-floating transition-all duration-500 border border-transparent hover:border-stone-50">
                <div className="mb-8">
                  <div className="flex items-start justify-between mb-6">
                    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-medium uppercase tracking-wide ${client.status === 'active'
                      ? 'bg-sage-light text-sage-text'
                      : 'bg-sand-light text-sand-text'
                      }`}>
                      {client.status || 'Unknown'}
                    </span>
                    <div className="size-10 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center text-sm font-medium">
                      {client.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <h3 className="text-xl font-medium text-stone-800 mb-3">{client.name}</h3>
                  <div className="flex flex-col gap-2 mb-8 text-sm text-stone-500 font-light">
                    {client.phone && (
                      <div className="flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-[16px] text-stone-300">phone</span>
                        <span>{client.phone}</span>
                      </div>
                    )}
                    {client.email ? (
                      <div className="flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-[16px] text-stone-300">mail</span>
                        <span>{client.email}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 opacity-0">
                        <span className="material-symbols-outlined text-[16px]">mail</span>
                        <span>-</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-6 border-t border-stone-50">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-stone-300">folder_open</span>
                    <span className="text-xs text-stone-400 font-light">View Profile</span>
                  </div>
                  <Link href={`/clients/${client.id}`} className="text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors flex items-center gap-2 group px-3 py-1.5 rounded-lg hover:bg-stone-50">
                    Open
                    <span className={`material-symbols-outlined text-[16px] font-light group-hover:translate-x-0.5 transition-transform`}>
                      arrow_forward
                    </span>
                  </Link>
                </div>
              </div>
            ))
          )}
          <div onClick={() => setIsSessionModalOpen(true)} className="bg-stone-50/50 rounded-2xl border border-stone-100 p-8 flex flex-col items-center justify-center hover:bg-white hover:shadow-subtle transition-all duration-300 cursor-pointer min-h-[420px] group">
            <div className="size-14 rounded-full bg-white shadow-sm flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <span className="material-symbols-outlined text-stone-400 text-[26px] font-light">add</span>
            </div>
            <h3 className="text-lg font-medium text-stone-600 mb-2">Schedule Session</h3>
            <p className="text-sm text-stone-400 text-center font-light max-w-[200px]">Add a new appointment for an existing or new profile</p>
          </div>
        </div>
        <div className="mt-12 flex items-center justify-between border-t border-stone-100 pt-8">
          <p className="text-xs text-stone-400 font-light">Showing <span className="font-medium text-stone-600">{filteredClients.length > 0 ? 1 : 0}-{filteredClients.length}</span> of <span className="font-medium text-stone-600">{clients.length}</span> patients</p>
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

      {isClientModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={() => setIsClientModalOpen(false)}></div>
          <div className="relative w-full max-w-xl bg-warm-neutral rounded-2xl shadow-float overflow-hidden transform transition-all scale-100 opacity-100 border border-white/60 flex flex-col max-h-[85svh]">
            <div className="px-6 pt-6 sm:px-8 sm:pt-8 pb-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-2xl font-serif text-slate-800 tracking-tight">New Patient Profile</h3>
                <p className="text-sm text-slate-500 mt-1 font-light">Add a client to your directory.</p>
              </div>
              <button onClick={() => setIsClientModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-black/5 bg-transparent">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <ClientForm
              onSubmit={handleCreateClient}
              onCancel={() => setIsClientModalOpen(false)}
              isLoading={isCreatingClient}
            />
          </div>
        </div>
      )}

      {isSessionModalOpen && (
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
              clients={clients}
              onSubmit={handleCreateSession}
              onCancel={() => setIsSessionModalOpen(false)}
              isLoading={isCreatingSession}
            />
          </div>
        </div>
      )}
    </>
  );
}
