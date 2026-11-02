"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAuthenticated } from "../../lib/auth";

// Pages reachable without a session: the marketing landing ("/"), the legacy
// "/welcome" redirect, and the auth screens themselves.
const PUBLIC_PATHS = ["/", "/welcome", "/login", "/register"];
// Auth screens an already-signed-in user shouldn't sit on.
const AUTH_PAGES = ["/login", "/register"];

// Subscribe to cross-tab auth changes (login/logout in another tab).
function subscribe(callback: () => void) {
    window.addEventListener("storage", callback);
    return () => window.removeEventListener("storage", callback);
}

/**
 * Gates protected routes behind authentication while leaving the public
 * marketing and auth pages open.
 *
 * - Unauthenticated on a protected route (/dashboard, /session, /clients/...) -> /login.
 * - Already authenticated on /login or /register -> /dashboard.
 * - Public pages ("/", "/welcome") render for everyone.
 *
 * Auth state is read via useSyncExternalStore (SSR snapshot = "unknown") so
 * it's computed during render — the effect only performs the navigation.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();

    const authed = useSyncExternalStore<boolean | null>(
        subscribe,
        () => isAuthenticated(), // client snapshot
        () => null               // Authentication is unknown until browser storage is read.
    );

    const isPublic = PUBLIC_PATHS.includes(pathname);
    const onAuthPage = AUTH_PAGES.includes(pathname);

    const redirectTo =
        authed === null ? null : !authed && !isPublic ? "/login" : authed && onAuthPage ? "/dashboard" : null;

    useEffect(() => {
        if (redirectTo) router.replace(redirectTo);
    }, [redirectTo, router]);

    if ((!isPublic && authed === null) || redirectTo) {
        return (
            <div className="min-h-screen flex items-center justify-center text-stone-400 text-sm">
                Loading…
            </div>
        );
    }

    return <>{children}</>;
}
