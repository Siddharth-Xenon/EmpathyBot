"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { label: string; href: string; enabled: boolean };

// The dashboard IS the patient directory, so it's the only built top-level route today.
// Schedule/Settings are surfaced but clearly marked "Soon" instead of shipping dead `#` links.
const NAV_ITEMS: NavItem[] = [
    { label: "Dashboard", href: "/dashboard", enabled: true },
    { label: "Schedule", href: "/schedule", enabled: false },
    { label: "Settings", href: "/settings", enabled: false },
];

export function AppHeader() {
    const pathname = usePathname();
    const [openMenu, setOpenMenu] = useState<"bell" | "account" | null>(null);
    const actionsRef = useRef<HTMLDivElement>(null);

    // Close popovers on outside click or Escape.
    useEffect(() => {
        if (!openMenu) return;
        function onPointerDown(e: PointerEvent) {
            if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
                setOpenMenu(null);
            }
        }
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") setOpenMenu(null);
        }
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [openMenu]);

    const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

    function handleSignOut() {
        try {
            ["token", "authToken", "jwt", "access_token", "empathy_token"].forEach((k) =>
                localStorage.removeItem(k)
            );
        } catch {
            /* ignore storage access errors */
        }
        window.location.href = "/";
    }

    // The marketing landing (now at "/", plus the legacy "/welcome" redirect) renders its
    // own header, so suppress the app chrome there.
    if (pathname === "/" || pathname?.startsWith("/welcome")) {
        return null;
    }

    return (
        <header className="flex items-center justify-between whitespace-nowrap bg-warm-white/80 backdrop-blur-md px-6 py-4 md:px-10 md:py-6 sticky top-0 z-50 border-b border-stone-100/50">
            <div className="flex items-center gap-12">
                <Link href="/dashboard" className="flex items-center gap-3 group" aria-label="EmpathySpace — go to dashboard">
                    <div className="size-9 bg-stone-100 rounded-xl flex items-center justify-center text-stone-600 group-hover:bg-sage-light group-hover:text-sage-text transition-colors">
                        <span className="material-symbols-outlined text-[20px] font-light">spa</span>
                    </div>
                    <span className="text-stone-700 text-lg font-medium tracking-tight">EmpathySpace</span>
                </Link>
                <nav className="hidden md:flex items-center gap-8" aria-label="Primary">
                    {NAV_ITEMS.map((item) =>
                        item.enabled ? (
                            <Link
                                key={item.label}
                                href={item.href}
                                aria-current={isActive(item.href) ? "page" : undefined}
                                className={`text-sm font-medium transition-colors pb-0.5 ${isActive(item.href)
                                    ? "text-stone-800 border-b border-stone-800"
                                    : "text-stone-500 hover:text-stone-800"
                                    }`}
                            >
                                {item.label}
                            </Link>
                        ) : (
                            <span
                                key={item.label}
                                title="Coming soon"
                                aria-disabled="true"
                                className="text-sm font-medium text-stone-300 cursor-not-allowed pb-0.5 flex items-center gap-1.5"
                            >
                                {item.label}
                                <span className="text-[9px] font-semibold uppercase tracking-wider bg-stone-100 text-stone-400 px-1.5 py-0.5 rounded-full">Soon</span>
                            </span>
                        )
                    )}
                </nav>
            </div>

            <div ref={actionsRef} className="flex items-center gap-3 sm:gap-5">
                {/* Notifications */}
                <div className="relative">
                    <button
                        onClick={() => setOpenMenu((m) => (m === "bell" ? null : "bell"))}
                        aria-label="Notifications"
                        aria-haspopup="dialog"
                        aria-expanded={openMenu === "bell"}
                        className={`relative p-2 transition-colors rounded-full hover:bg-stone-50 ${openMenu === "bell" ? "text-stone-700 bg-stone-50" : "text-stone-500 hover:text-stone-700"}`}
                    >
                        <span className="material-symbols-outlined font-light text-[22px]">notifications</span>
                    </button>
                    {openMenu === "bell" && (
                        <div role="dialog" aria-label="Notifications" className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-floating border border-stone-100 p-5 z-50">
                            <p className="text-xs font-semibold uppercase tracking-widest text-stone-400 mb-3">Notifications</p>
                            <div className="flex flex-col items-center text-center py-4 gap-2">
                                <span className="material-symbols-outlined text-stone-300 text-[28px] font-light">check_circle</span>
                                <p className="text-sm text-stone-600 font-medium">You&apos;re all caught up</p>
                                <p className="text-xs text-stone-400 font-light">New session and transcript alerts will appear here.</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Account */}
                <div className="relative">
                    <button
                        onClick={() => setOpenMenu((m) => (m === "account" ? null : "account"))}
                        aria-label="Account menu"
                        aria-haspopup="menu"
                        aria-expanded={openMenu === "account"}
                        className="bg-stone-200 rounded-full size-9 flex items-center justify-center text-stone-600 hover:text-stone-800 hover:ring-2 hover:ring-stone-100 transition-all"
                    >
                        <span className="material-symbols-outlined text-[20px]">person</span>
                    </button>
                    {openMenu === "account" && (
                        <div role="menu" aria-label="Account" className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-floating border border-stone-100 p-2 z-50">
                            <div className="px-3 py-2.5 border-b border-stone-100 mb-1">
                                <p className="text-sm font-medium text-stone-800">My Account</p>
                                <p className="text-xs text-stone-400 font-light">Practitioner</p>
                            </div>
                            <button
                                type="button"
                                role="menuitem"
                                onClick={handleSignOut}
                                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[18px] font-light">logout</span>
                                Sign out
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}
