import { useState } from "react";
import type { Client, ClientCreateRequest } from "../../../lib/types/api";

interface ClientFormProps {
    initialData?: Client;
    onSubmit: (data: ClientCreateRequest) => Promise<void>;
    onCancel: () => void;
    isLoading?: boolean;
}

export function ClientForm({ initialData, onSubmit, onCancel, isLoading }: ClientFormProps) {
    const [name, setName] = useState(initialData?.name || "");
    const [phone, setPhone] = useState(initialData?.phone || "");
    const [email, setEmail] = useState(initialData?.email || "");
    const [dob, setDob] = useState(initialData?.date_of_birth || "");
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (!name.trim() || !phone.trim()) {
            setError("Name and Phone are required.");
            return;
        }

        try {
            await onSubmit({
                name: name.trim(),
                phone: phone.trim(),
                email: email.trim() || undefined,
                date_of_birth: dob || undefined,
            });
        } catch (err: any) {
            setError(err.message || "An error occurred while saving the patient.");
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col h-full">
            <div className="px-8 pb-8 pt-2 overflow-y-auto flex-1">
                {error && (
                    <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-xl text-sm border border-red-100 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        {error}
                    </div>
                )}

                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Required Details</label>

                    <div className="space-y-4">
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">person</span>
                            </div>
                            <input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="Patient Full Name"
                                required
                                type="text"
                            />
                        </div>

                        <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">phone</span>
                            </div>
                            <input
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="Phone Number"
                                required
                                type="tel"
                            />
                        </div>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col mb-5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Optional Information</label>

                    <div className="space-y-4">
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">mail</span>
                            </div>
                            <input
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="Email Address"
                                type="email"
                            />
                        </div>

                        <div className="relative">
                            <span className="material-symbols-outlined absolute left-3 top-3.5 text-sage-green text-[20px]">calendar_month</span>
                            <div className="relative">
                                <span className="absolute left-11 top-[2px] text-[10px] font-bold text-slate-400 uppercase tracking-wider pointer-events-none bg-slate-50 px-1 rounded">Date of Birth</span>
                                <input
                                    value={dob}
                                    onChange={(e) => setDob(e.target.value)}
                                    className="block w-full pl-11 pr-3 pt-4 pb-2 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    type="date"
                                />
                            </div>
                        </div>

                    </div>
                </div>
            </div>

            <div className="px-8 py-5 bg-white border-t border-slate-100 flex items-center justify-end gap-3 mt-auto">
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
                    disabled={isLoading || !name.trim() || !phone.trim()}
                    className="flex items-center gap-2 bg-sage-green hover:bg-[#7a9186] text-white text-sm font-medium px-8 py-2.5 rounded-xl shadow-md hover:shadow-lg transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <span>{isLoading ? "Saving..." : "Save Patient"}</span>
                    <span className="material-symbols-outlined text-[18px]">check</span>
                </button>
            </div>
        </form>
    );
}
