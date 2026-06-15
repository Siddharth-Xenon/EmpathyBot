"use client";

import { useEffect, useRef, useId } from "react";

type ModalSize = "md" | "lg" | "xl" | "2xl" | "3xl";

const SIZE_CLASS: Record<ModalSize, string> = {
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "3xl": "max-w-3xl",
};

interface ModalProps {
    /** Called when the user dismisses the modal (Escape, scrim click, or close button). */
    onClose: () => void;
    title: string;
    subtitle?: string;
    size?: ModalSize;
    children: React.ReactNode;
}

/**
 * Accessible dialog primitive shared by every modal in the app.
 *
 * Handles the behaviours the hand-rolled modals were missing:
 * - Escape closes the dialog
 * - focus is trapped inside while open and restored to the trigger on close
 * - background scroll is locked
 * - role="dialog" + aria-modal + aria-labelledby for screen readers
 *
 * The parent is expected to mount this conditionally (`{open && <Modal …>}`),
 * so opening/closing maps to mount/unmount.
 */
export function Modal({ onClose, title, subtitle, size = "xl", children }: ModalProps) {
    const panelRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const descId = useId();

    useEffect(() => {
        const previouslyFocused = document.activeElement as HTMLElement | null;
        const panel = panelRef.current;

        const focusable = () =>
            Array.from(
                panel?.querySelectorAll<HTMLElement>(
                    'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
                ) ?? []
            ).filter((el) => el.offsetParent !== null);

        // Move focus into the dialog (first field if present, else the panel).
        const first = focusable()[0];
        (first ?? panel)?.focus();

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
                return;
            }
            if (e.key === "Tab") {
                const items = focusable();
                if (items.length === 0) return;
                const firstItem = items[0];
                const lastItem = items[items.length - 1];
                if (e.shiftKey && document.activeElement === firstItem) {
                    e.preventDefault();
                    lastItem.focus();
                } else if (!e.shiftKey && document.activeElement === lastItem) {
                    e.preventDefault();
                    firstItem.focus();
                }
            }
        }

        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.body.style.overflow = prevOverflow;
            previouslyFocused?.focus?.();
        };
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 glass-backdrop transition-opacity" onClick={onClose} aria-hidden="true"></div>
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={subtitle ? descId : undefined}
                tabIndex={-1}
                className={`relative w-full ${SIZE_CLASS[size]} bg-warm-neutral rounded-2xl shadow-float overflow-hidden border border-white/60 flex flex-col max-h-[85svh] focus:outline-none`}
            >
                <div className="px-6 pt-6 sm:px-8 sm:pt-8 pb-4 flex items-center justify-between shrink-0">
                    <div>
                        <h2 id={titleId} className="text-2xl font-serif text-slate-800 tracking-tight">{title}</h2>
                        {subtitle && <p id={descId} className="text-sm text-slate-500 mt-1 font-light">{subtitle}</p>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close dialog"
                        className="text-slate-400 hover:text-slate-600 transition-colors p-2 rounded-full hover:bg-black/5 bg-transparent"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}
