import Image from "next/image";
import Link from "next/link";

export default function SessionDetail() {
  return (
    <div className="bg-[#f8f9fa] font-sans text-text-primary antialiased min-h-screen flex flex-col selection:bg-primary-light selection:text-primary relative">
      <header className="flex items-center justify-between whitespace-nowrap bg-white/80 backdrop-blur-sm px-8 py-3 sticky top-0 z-40 border-b border-gray-100">
        <div className="flex items-center gap-6">
          <Link className="flex items-center gap-2 text-slate-400 hover:text-primary transition-colors" href="/">
            <span className="material-symbols-outlined font-light">arrow_back</span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="size-8 bg-primary/5 rounded-full flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[20px] font-light">spa</span>
            </div>
            <h2 className="text-slate-800 text-lg font-medium tracking-tight">EmpathySpace</h2>
          </div>
        </div>
        <nav className="hidden md:flex items-center gap-10">
          <Link className="text-slate-500 hover:text-primary text-sm font-medium transition-colors" href="/">Dashboard</Link>
          <Link className="text-primary text-sm font-medium" href="#">Patients</Link>
          <Link className="text-slate-500 hover:text-primary text-sm font-medium transition-colors" href="#">Schedule</Link>
          <Link className="text-slate-500 hover:text-primary text-sm font-medium transition-colors" href="#">Settings</Link>
        </nav>
        <div className="flex items-center gap-5">
          <button className="relative p-1 text-slate-400 hover:text-primary transition-colors">
            <span className="material-symbols-outlined font-light">notifications</span>
            <span className="absolute top-1.5 right-1.5 size-1.5 bg-red-500 rounded-full ring-2 ring-white"></span>
          </button>
          <div className="bg-center bg-no-repeat aspect-square bg-cover rounded-full size-8 ring-1 ring-slate-100 cursor-pointer" style={{ backgroundImage: 'url("https://lh3.googleusercontent.com/aida-public/AB6AXuBZR8otGTn3IRsvQEDVQz_tDy1jlfOoGyY7vFUgeI8q2g5wUyiqzocMcDJcSWeeS1hmvAECqWXN9g8FtBnfeaVJYECm5b37aqbYhnuBmpf9E0z1rWZ3ujEMaQAY1k1dJLtGm-iwonWZPsiFXTzc_hHgYqe3YND6nY7_Y0iKdvUaxUzzTUyJvNMCtMynWh9zleY8UrZ4ZKjLoZKpd_d43Zm4lUHbRnoo2gy0mbGfuVPJ8ZvXVP9o8n8zxThipioK9Uk3PoATVWYbKQ")' }}></div>
        </div>
      </header>
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-8 py-10 z-0">
        <div className="mb-10 space-y-6">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-medium text-slate-400">
            <Link className="hover:text-primary transition-colors" href="#">Patients</Link>
            <span className="text-slate-200">/</span>
            <span className="text-slate-900">Aarav Patel</span>
            <span className="text-slate-200">/</span>
            <span className="text-primary">Session #4</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-8">
            <div>
              <div className="flex items-center gap-4 mb-3">
                <h1 className="text-3xl font-serif text-slate-900">Aarav Patel</h1>
                <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-100">
                  Pending Upload
                </span>
              </div>
              <div className="flex items-center gap-6 text-slate-500 text-sm font-medium">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-slate-400">calendar_today</span>
                  Oct 24, 2023
                </span>
                <span className="w-px h-4 bg-slate-200"></span>
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-slate-400">schedule</span>
                  10:00 AM - 11:00 AM
                </span>
                <span className="w-px h-4 bg-slate-200"></span>
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-slate-400">videocam</span>
                  Telehealth
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-100 rounded-lg p-5 max-w-lg w-full lg:w-auto shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Initial Notes</p>
                <span className="text-[10px] text-slate-300">Updated 15m ago</span>
              </div>
              <p className="text-slate-600 text-sm leading-relaxed font-serif italic">
                &quot;Patient reported increased anxiety regarding work deadlines. Focus on CBT techniques today.&quot;
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 h-full min-h-[600px]">
          <div className="lg:col-span-4 flex flex-col gap-6">
            <div className="bg-white rounded-xl shadow-card overflow-hidden">
              <div className="px-6 py-4 border-b border-black/5 bg-white flex justify-between items-center">
                <h3 className="font-medium text-slate-900 text-sm flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[20px]">mic</span>
                  Audio Source
                </h3>
              </div>
              <div className="p-6 bg-background-subtle">
                <div className="border border-dashed border-slate-300 rounded-lg bg-white p-8 flex flex-col items-center justify-center text-center transition-all hover:border-primary/50 hover:bg-primary/5 cursor-pointer group">
                  <div className="size-10 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform group-hover:border-primary/20 group-hover:bg-white">
                    <span className="material-symbols-outlined text-slate-400 group-hover:text-primary transition-colors text-xl">cloud_upload</span>
                  </div>
                  <p className="text-slate-900 font-medium text-sm mb-1">Upload recording</p>
                  <p className="text-xs text-slate-400 mb-5 font-light">MP3, WAV, M4A up to 100MB</p>
                  <button className="px-4 py-1.5 bg-white border border-slate-200 rounded text-xs font-medium text-slate-600 shadow-sm hover:text-primary hover:border-primary/30 transition-colors">
                    Select File
                  </button>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-xl shadow-card flex-1 flex flex-col">
              <div className="px-6 py-4 border-b border-black/5 bg-white">
                <h3 className="font-medium text-slate-900 text-sm flex items-center gap-2">
                  <span className="material-symbols-outlined text-slate-400 text-[20px]">psychology</span>
                  Processing &amp; Analysis
                </h3>
              </div>
              <div className="p-2 flex-1">
                <div className="flex flex-col gap-0.5">
                  <div className="group px-4 py-3 rounded-lg flex items-start gap-3 opacity-60 hover:bg-slate-50 transition-colors cursor-not-allowed">
                    <span className="material-symbols-outlined text-slate-300 text-[20px] mt-0.5">summarize</span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-medium text-slate-700">Clinical Summary</h4>
                        <span className="material-symbols-outlined text-slate-200 text-[16px]">lock</span>
                      </div>
                      <p className="text-xs text-slate-400 font-light mt-0.5">Key highlights from transcript</p>
                    </div>
                  </div>
                  <div className="group px-4 py-3 rounded-lg flex items-start gap-3 opacity-60 hover:bg-slate-50 transition-colors cursor-not-allowed">
                    <span className="material-symbols-outlined text-slate-300 text-[20px] mt-0.5">analytics</span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-medium text-slate-700">Sentiment Analysis</h4>
                        <span className="material-symbols-outlined text-slate-200 text-[16px]">lock</span>
                      </div>
                      <p className="text-xs text-slate-400 font-light mt-0.5">Emotional patterns &amp; themes</p>
                    </div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-dashed border-slate-100 px-4 py-3 opacity-60 cursor-not-allowed">
                    <div className="flex items-start gap-3 mb-3">
                      <span className="material-symbols-outlined text-slate-300 text-[20px] mt-0.5">description</span>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-medium text-slate-700">Documentation</h4>
                          <span className="material-symbols-outlined text-slate-200 text-[16px]">lock</span>
                        </div>
                        <p className="text-xs text-slate-400 font-light mt-0.5">Generate SOAP/DAP notes</p>
                      </div>
                    </div>
                    <div className="pl-8">
                      <div className="relative">
                        <select className="w-full text-xs rounded border border-slate-200 bg-slate-50 text-slate-400 py-2 pl-3 pr-8 appearance-none cursor-not-allowed font-medium" disabled>
                          <option>Standard SOAP Template</option>
                        </select>
                        <span className="material-symbols-outlined absolute right-2 top-2 text-slate-400 text-sm pointer-events-none">expand_more</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="px-6 py-4 bg-background-subtle rounded-b-xl border-t border-black/5 text-center">
                <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
                  <span className="material-symbols-outlined text-[14px]">info</span>
                  Upload audio to enable AI processing
                </p>
              </div>
            </div>
          </div>
          <div className="lg:col-span-8 flex flex-col h-full">
            <div className="bg-background-paper rounded-xl shadow-card h-full flex flex-col overflow-hidden border border-slate-200/60 relative">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary/20 to-transparent opacity-50"></div>
              <div className="px-8 pt-6 pb-0 border-b border-black/5 flex items-center justify-between bg-white">
                <div className="flex gap-6">
                  <button className="pb-3 text-xs font-semibold tracking-wide text-slate-300 uppercase hover:text-slate-400 transition-colors cursor-not-allowed border-b-2 border-transparent" disabled>
                    Transcript
                  </button>
                  <button className="pb-3 text-xs font-semibold tracking-wide text-primary uppercase border-b-2 border-primary">
                    Clinical Notes
                  </button>
                  <button className="pb-3 text-xs font-semibold tracking-wide text-slate-300 uppercase hover:text-slate-400 transition-colors cursor-not-allowed border-b-2 border-transparent" disabled>
                    Insights
                  </button>
                </div>
                <div className="pb-2 flex gap-1">
                  <button className="p-2 text-slate-300 hover:text-slate-500 transition-colors cursor-not-allowed" disabled>
                    <span className="material-symbols-outlined text-[20px]">print</span>
                  </button>
                  <button className="p-2 text-slate-300 hover:text-slate-500 transition-colors cursor-not-allowed" disabled>
                    <span className="material-symbols-outlined text-[20px]">ios_share</span>
                  </button>
                </div>
              </div>
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-background-paper relative">
                <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
                <div className="w-full max-w-md mx-auto relative z-10">
                  <div className="flex justify-center mb-8">
                    <div className="relative">
                      <div className="size-16 bg-white border border-slate-100 rounded-xl shadow-sm flex items-center justify-center transform rotate-3 z-10 relative">
                        <span className="material-symbols-outlined text-slate-300 text-3xl font-light">description</span>
                      </div>
                      <div className="size-16 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center absolute top-0 left-0 transform -rotate-6 -z-0">
                      </div>
                      <div className="absolute -right-3 -top-3 bg-primary/10 text-primary rounded-full p-1.5 border border-white shadow-sm z-20">
                        <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
                      </div>
                    </div>
                  </div>
                  <h3 className="text-xl font-serif text-slate-800 mb-3">Waiting for Session Data</h3>
                  <p className="text-slate-500 font-light leading-relaxed mb-8 text-sm">
                    Once the session recording is uploaded, the AI will automatically transcribe and structure your clinical documentation here.
                  </p>
                  <div className="inline-flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-full text-[11px] text-slate-400 font-medium border border-slate-100">
                    <span className="material-symbols-outlined text-[14px]">lock</span>
                    <span>End-to-End Encrypted Workspace</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
