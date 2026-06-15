"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authService } from "../../lib/api/auth";

export default function RegisterPage() {
    const router = useRouter();
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        if (password.length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }

        setSubmitting(true);
        try {
            await authService.register({ name, email, password });
            router.replace("/dashboard");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Registration failed");
            setSubmitting(false);
        }
    }

    return (
        <main className="min-h-screen flex items-center justify-center px-4 bg-stone-50">
            <div className="w-full max-w-md">
                <div className="flex flex-col items-center mb-8">
                    <div className="size-12 bg-stone-100 rounded-2xl flex items-center justify-center text-stone-600 mb-4">
                        <span className="material-symbols-outlined text-[26px] font-light">spa</span>
                    </div>
                    <h1 className="text-2xl font-medium text-stone-800 tracking-tight">Create your account</h1>
                    <p className="text-stone-500 text-sm mt-1 font-light">Start using EmpathySpace</p>
                </div>

                <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-8 flex flex-col gap-5 border border-stone-100">
                    {error && (
                        <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3">
                            {error}
                        </div>
                    )}

                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-stone-500 uppercase tracking-wide">Full name</span>
                        <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            autoComplete="name"
                            className="px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-700 focus:outline-none focus:ring-2 focus:ring-stone-300 focus:bg-white transition-all"
                            placeholder="Dr. Jane Smith"
                        />
                    </label>

                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-stone-500 uppercase tracking-wide">Email</span>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            className="px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-700 focus:outline-none focus:ring-2 focus:ring-stone-300 focus:bg-white transition-all"
                            placeholder="you@example.com"
                        />
                    </label>

                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-stone-500 uppercase tracking-wide">Password</span>
                        <input
                            type="password"
                            required
                            minLength={8}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="new-password"
                            className="px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-700 focus:outline-none focus:ring-2 focus:ring-stone-300 focus:bg-white transition-all"
                            placeholder="At least 8 characters"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={submitting}
                        className="mt-2 px-6 py-2.5 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-sm hover:bg-stone-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {submitting ? "Creating account…" : "Create account"}
                    </button>
                </form>

                <p className="text-center text-sm text-stone-500 mt-6 font-light">
                    Already have an account?{" "}
                    <Link href="/login" className="text-stone-700 font-medium hover:text-stone-900 transition-colors">
                        Sign in
                    </Link>
                </p>
            </div>
        </main>
    );
}
