import Link from "next/link";

export default function NotFound() {
    return (
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-6 py-24 flex flex-col items-center justify-center text-center">
            <div className="size-16 bg-stone-100 rounded-2xl flex items-center justify-center text-stone-500 mb-8">
                <span className="material-symbols-outlined text-[32px] font-light">spa</span>
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Error 404</p>
            <h1 className="text-3xl md:text-4xl font-light text-stone-800 tracking-tight mb-3">This page could not be found</h1>
            <p className="text-stone-500 font-light text-base max-w-md mb-10">
                The page you&apos;re looking for doesn&apos;t exist or may have moved. Let&apos;s get you back to your patients.
            </p>
            <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 px-6 py-3 bg-stone-800 text-stone-50 text-sm font-medium rounded-xl shadow-subtle hover:bg-stone-700 hover:shadow-floating transition-all"
            >
                <span className="material-symbols-outlined text-[18px] font-light">arrow_back</span>
                Back to Dashboard
            </Link>
        </main>
    );
}
