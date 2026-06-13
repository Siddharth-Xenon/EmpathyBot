"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAuthenticated } from "../../lib/auth";

// Routes reachable without a session.
const PUBLIC_PATHS = ["/login", "/register"];

// Subscribe to cross-tab auth changes (login/logout in another tab).
function subscribe(callback: () => void) {
    window.addEventListener("storage", callback);
    return () => window.removeEventListener("storage", callback);
}

/**
 * Gates the whole app behind authentication.
 *
 * - Unauthenticated user on a protected route -> redirect to /login.
 * - Authenticated user on /login or /register -> redirect to the dashboard.
 * - Renders a minimal placeholder while a redirect is pending so protected
 *   content never flashes.
 *
 * Auth state is read via useSyncExternalStore (SSR snapshot = "not authed")
 * so the value is computed during render — the effect only performs the
 * navigation side effect.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();

    const authed = useSyncExternalStore(
        subscribe,
        () => isAuthenticated(), // client snapshot
        () => false              // server snapshot — always unauthenticated
    );

    const isPublic = PUBLIC_PATHS.includes(pathname);
    const mustRedirect = (!authed && !isPublic) || (authed && isPublic);

    useEffect(() => {
        if (!authed && !isPublic) {
            router.replace("/login");
        } else if (authed && isPublic) {
            router.replace("/");
        }
    }, [authed, isPublic, router]);

    if (mustRedirect) {
        return (
            <div className="min-h-screen flex items-center justify-center text-stone-400 text-sm">
                Loading…
            </div>
        );
    }

    return <>{children}</>;
}
