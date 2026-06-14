import { useState } from "react";
import type { Client, ClientCreateRequest, Medication, EmergencyContact } from "../../../lib/types/api";

const RISK_FLAG_OPTIONS = [
    { value: "SI", label: "Suicidal Ideation", icon: "warning" },
    { value: "SH", label: "Self-Harm", icon: "health_and_safety" },
    { value: "abuse_history", label: "Abuse History", icon: "shield" },
    { value: "substance_use", label: "Substance Use", icon: "local_pharmacy" },
];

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
    const [gender, setGender] = useState(initialData?.gender || "");
    const [pronouns, setPronouns] = useState(initialData?.pronouns || "");
    const [diagnosisEntries, setDiagnosisEntries] = useState<string[]>(initialData?.diagnosis || []);
    const [diagnosisInput, setDiagnosisInput] = useState("");
    const [treatmentModality, setTreatmentModality] = useState(initialData?.treatment_modality || "");
    const [medications, setMedications] = useState<Medication[]>(initialData?.medications || []);
    const [riskFlags, setRiskFlags] = useState<string[]>(initialData?.risk_flags || []);
    const [emergencyContact, setEmergencyContact] = useState<EmergencyContact>(
        initialData?.emergency_contact || { name: "", phone: "" }
    );
    const [referralSource, setReferralSource] = useState(initialData?.referral_source || "");
    const [insuranceRef, setInsuranceRef] = useState(initialData?.insurance_reference || "");
    const [intakeNotes, setIntakeNotes] = useState(initialData?.intake_notes || "");
    const [error, setError] = useState("");

    const handleAddDiagnosis = () => {
        const val = diagnosisInput.trim();
        if (val && !diagnosisEntries.includes(val)) {
            setDiagnosisEntries([...diagnosisEntries, val]);
            setDiagnosisInput("");
        }
    };

    const handleRemoveDiagnosis = (index: number) => {
        setDiagnosisEntries(diagnosisEntries.filter((_, i) => i !== index));
    };

    const handleAddMedication = () => {
        setMedications([...medications, { name: "", dosage: "", notes: "" }]);
    };

    const handleUpdateMedication = (index: number, field: keyof Medication, value: string) => {
        const updated = [...medications];
        updated[index] = { ...updated[index], [field]: value };
        setMedications(updated);
    };

    const handleRemoveMedication = (index: number) => {
        setMedications(medications.filter((_, i) => i !== index));
    };

    const toggleRiskFlag = (flag: string) => {
        setRiskFlags(prev =>
            prev.includes(flag) ? prev.filter(f => f !== flag) : [...prev, flag]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (!name.trim() || !phone.trim()) {
            setError("Name and Phone are required.");
            return;
        }

        const cleanMeds = medications.filter(m => m.name.trim());
        const hasEmergencyContact = emergencyContact.name.trim() && emergencyContact.phone.trim();

        try {
            await onSubmit({
                name: name.trim(),
                phone: phone.trim(),
                email: email.trim() || undefined,
                date_of_birth: dob || undefined,
                gender: gender.trim() || undefined,
                pronouns: pronouns.trim() || undefined,
                diagnosis: diagnosisEntries.length > 0 ? diagnosisEntries : undefined,
                treatment_modality: treatmentModality.trim() || undefined,
                medications: cleanMeds.length > 0 ? cleanMeds : undefined,
                risk_flags: riskFlags.length > 0 ? riskFlags : undefined,
                emergency_contact: hasEmergencyContact ? emergencyContact : undefined,
                referral_source: referralSource.trim() || undefined,
                insurance_reference: insuranceRef.trim() || undefined,
                intake_notes: intakeNotes.trim() || undefined,
            });
        } catch (err: any) {
            setError(err.message || "An error occurred while saving the patient.");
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

                {/* Required Details */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">Required Details</p>
                    <div className="space-y-4">
                        <div className="relative group">
                            <label htmlFor="client-name" className="block text-xs font-medium text-slate-600 mb-1.5">Full Name <span className="text-red-500" aria-hidden="true">*</span></label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">person</span>
                            </div>
                            <input id="client-name" value={name} onChange={(e) => setName(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="e.g. Jane Doe" required aria-required="true" autoComplete="name" type="text" />
                        </div>
                        <div className="relative group">
                            <label htmlFor="client-phone" className="block text-xs font-medium text-slate-600 mb-1.5">Phone Number <span className="text-red-500" aria-hidden="true">*</span></label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">phone</span>
                            </div>
                            <input id="client-phone" value={phone} onChange={(e) => setPhone(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="e.g. +1 555 123 4567" required aria-required="true" autoComplete="tel" type="tel" />
                        </div>
                    </div>
                </div>

                {/* Contact & Demographics */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">Contact &amp; Demographics</p>
                    <div className="space-y-4">
                        <div className="relative group">
                            <label htmlFor="client-email" className="block text-xs font-medium text-slate-600 mb-1.5">Email Address</label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[22px]">mail</span>
                            </div>
                            <input id="client-email" value={email} onChange={(e) => setEmail(e.target.value)}
                                className="block w-full pl-11 pr-4 py-3 bg-slate-50 border-0 rounded-xl text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sage-green/50 focus:bg-white transition-all"
                                placeholder="e.g. jane@email.com" autoComplete="email" type="email" />
                        </div>
                        <div className="relative">
                            <label htmlFor="client-dob" className="block text-xs font-medium text-slate-600 mb-1.5">Date of Birth</label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-2.5 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[20px]">calendar_month</span>
                            </div>
                            <input id="client-dob" value={dob} onChange={(e) => setDob(e.target.value)}
                                className="block w-full pl-11 pr-3 py-2.5 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                type="date" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="relative">
                                <label htmlFor="client-gender" className="block text-xs font-medium text-slate-600 mb-1.5">Gender</label>
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                    <span className="material-symbols-outlined text-sage-green text-[20px]">wc</span>
                                </div>
                                <select id="client-gender" value={gender} onChange={(e) => setGender(e.target.value)}
                                    className="block w-full pl-10 pr-3 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors appearance-none">
                                    <option value="">Select…</option>
                                    <option value="male">Male</option>
                                    <option value="female">Female</option>
                                    <option value="non_binary">Non-Binary</option>
                                    <option value="other">Other</option>
                                </select>
                            </div>
                            <div className="relative">
                                <label htmlFor="client-pronouns" className="block text-xs font-medium text-slate-600 mb-1.5">Pronouns</label>
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                    <span className="material-symbols-outlined text-sage-green text-[20px]">badge</span>
                                </div>
                                <input id="client-pronouns" value={pronouns} onChange={(e) => setPronouns(e.target.value)}
                                    className="block w-full pl-10 pr-3 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    placeholder="e.g. she/her" type="text" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Clinical Information */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                        <span className="material-symbols-outlined text-[14px]">clinical_notes</span>Clinical Information
                    </p>
                    <div className="space-y-4">
                        {/* Diagnosis multi-entry */}
                        <div>
                            <label htmlFor="client-diagnosis" className="block text-xs font-medium text-slate-600 mb-1.5">Diagnoses</label>
                            <div className="flex gap-2 mb-2">
                                <div className="relative flex-1">
                                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                        <span className="material-symbols-outlined text-sage-green text-[20px]">diagnosis</span>
                                    </div>
                                    <input id="client-diagnosis" value={diagnosisInput} onChange={(e) => setDiagnosisInput(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddDiagnosis(); } }}
                                        className="block w-full pl-10 pr-3 py-2.5 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                        placeholder="e.g. F41.1 - GAD, then press Enter" type="text" />
                                </div>
                                <button type="button" onClick={handleAddDiagnosis} aria-label="Add diagnosis"
                                    className="px-3 py-2 bg-sage-green/10 hover:bg-sage-green/20 text-sage-green rounded-xl text-sm font-medium transition-colors">
                                    <span className="material-symbols-outlined text-[18px]">add</span>
                                </button>
                            </div>
                            {diagnosisEntries.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                    {diagnosisEntries.map((d, i) => (
                                        <span key={i} className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium border border-blue-100">
                                            {d}
                                            <button type="button" onClick={() => handleRemoveDiagnosis(i)} className="text-blue-400 hover:text-blue-600 ml-1">
                                                <span className="material-symbols-outlined text-[14px]">close</span>
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Treatment modality */}
                        <div className="relative">
                            <label htmlFor="client-modality" className="block text-xs font-medium text-slate-600 mb-1.5">Treatment Modality</label>
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                <span className="material-symbols-outlined text-sage-green text-[20px]">psychology</span>
                            </div>
                            <input id="client-modality" value={treatmentModality} onChange={(e) => setTreatmentModality(e.target.value)}
                                className="block w-full pl-10 pr-3 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                placeholder="e.g. CBT, DBT, EMDR" type="text" />
                        </div>

                        {/* Medications */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-medium text-slate-500">Medications</span>
                                <button type="button" onClick={handleAddMedication}
                                    className="text-xs text-sage-green hover:text-sage-green/80 font-medium flex items-center gap-1 transition-colors">
                                    <span className="material-symbols-outlined text-[14px]">add</span> Add
                                </button>
                            </div>
                            {medications.map((med, i) => (
                                <div key={i} className="flex gap-2 mb-2 items-start">
                                    <input value={med.name} onChange={(e) => handleUpdateMedication(i, "name", e.target.value)}
                                        aria-label={`Medication ${i + 1} name`}
                                        className="flex-1 px-3 py-2 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                        placeholder="Medication name" />
                                    <input value={med.dosage || ""} onChange={(e) => handleUpdateMedication(i, "dosage", e.target.value)}
                                        aria-label={`Medication ${i + 1} dosage`}
                                        className="w-28 px-3 py-2 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                        placeholder="Dosage" />
                                    <button type="button" onClick={() => handleRemoveMedication(i)} aria-label={`Remove medication ${i + 1}`}
                                        className="p-2 text-slate-300 hover:text-red-400 transition-colors">
                                        <span className="material-symbols-outlined text-[16px]">delete</span>
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Risk & Safety */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-amber-100 mb-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-600 mb-3">
                        <span className="material-symbols-outlined text-[14px]">shield</span>Risk &amp; Safety
                    </p>
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-2">
                            {RISK_FLAG_OPTIONS.map(flag => (
                                <button key={flag.value} type="button" onClick={() => toggleRiskFlag(flag.value)}
                                    aria-pressed={riskFlags.includes(flag.value)}
                                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium border transition-all ${riskFlags.includes(flag.value)
                                        ? "bg-amber-50 border-amber-200 text-amber-800 shadow-sm"
                                        : "bg-slate-50 border-slate-100 text-slate-500 hover:border-slate-200"}`}>
                                    <span className="material-symbols-outlined text-[16px]">{riskFlags.includes(flag.value) ? "check_circle" : flag.icon}</span>
                                    {flag.label}
                                </button>
                            ))}
                        </div>

                        {/* Emergency Contact */}
                        <div className="pt-3 border-t border-slate-100">
                            <p className="text-xs font-medium text-slate-600 mb-2">Emergency Contact</p>
                            <div className="space-y-2">
                                <input value={emergencyContact.name} onChange={(e) => setEmergencyContact({ ...emergencyContact, name: e.target.value })}
                                    aria-label="Emergency contact name"
                                    className="block w-full px-3 py-2.5 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    placeholder="Contact Name" type="text" />
                                <div className="grid grid-cols-2 gap-2">
                                    <input value={emergencyContact.phone} onChange={(e) => setEmergencyContact({ ...emergencyContact, phone: e.target.value })}
                                        aria-label="Emergency contact phone"
                                        className="block w-full px-3 py-2.5 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                        placeholder="Phone" type="tel" />
                                    <input value={emergencyContact.relationship || ""} onChange={(e) => setEmergencyContact({ ...emergencyContact, relationship: e.target.value })}
                                        aria-label="Emergency contact relationship"
                                        className="block w-full px-3 py-2.5 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                        placeholder="Relationship" type="text" />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Administrative */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 mb-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                        <span className="material-symbols-outlined text-[14px]">folder_shared</span>Administrative
                    </p>
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="relative">
                                <label htmlFor="client-referral" className="block text-xs font-medium text-slate-600 mb-1.5">Referral Source</label>
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                    <span className="material-symbols-outlined text-sage-green text-[20px]">link</span>
                                </div>
                                <input id="client-referral" value={referralSource} onChange={(e) => setReferralSource(e.target.value)}
                                    className="block w-full pl-10 pr-3 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    placeholder="e.g. GP, self-referral" type="text" />
                            </div>
                            <div className="relative">
                                <label htmlFor="client-insurance" className="block text-xs font-medium text-slate-600 mb-1.5">Insurance / Billing Ref</label>
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-end pb-3 pointer-events-none">
                                    <span className="material-symbols-outlined text-sage-green text-[20px]">receipt_long</span>
                                </div>
                                <input id="client-insurance" value={insuranceRef} onChange={(e) => setInsuranceRef(e.target.value)}
                                    className="block w-full pl-10 pr-3 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors"
                                    placeholder="Policy or billing reference" type="text" />
                            </div>
                        </div>
                        <div>
                            <label htmlFor="client-intake" className="block text-xs font-medium text-slate-600 mb-1.5">Intake Notes</label>
                            <textarea id="client-intake" value={intakeNotes} onChange={(e) => setIntakeNotes(e.target.value)} rows={3}
                                className="block w-full px-4 py-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:ring-1 focus:ring-sage-green/50 focus:bg-white transition-colors resize-none"
                                placeholder="Free-form clinical observations from first contact…" />
                        </div>
                    </div>
                </div>
            </div>

            <div className="px-6 py-4 sm:px-8 sm:py-5 bg-white border-t border-slate-100 flex items-center justify-end gap-3 mt-auto">
                <button type="button" onClick={onCancel}
                    className="text-sm font-medium text-slate-500 hover:text-slate-800 px-5 py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                    disabled={isLoading}>
                    Cancel
                </button>
                <button type="submit"
                    disabled={isLoading || !name.trim() || !phone.trim()}
                    className="flex items-center justify-center gap-2 bg-stone-800 hover:bg-stone-700 text-stone-50 text-sm font-medium whitespace-nowrap px-8 py-2.5 rounded-xl shadow-subtle hover:shadow-floating transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed">
                    <span>{isLoading ? "Saving..." : "Save Patient"}</span>
                    <span className="material-symbols-outlined text-[18px]">check</span>
                </button>
            </div>
        </form>
    );
}
