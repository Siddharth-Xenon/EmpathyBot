"use client";

import Link from "next/link";
import type { RiskFormulation, RiskIndicator } from "../../../../lib/types/api";
import { RISK_SOURCE_LABELS, RISK_TYPE_LABELS } from "./shared";

/**
 * Slice 04 — Risk formulation panel.
 *
 * A persistent, visually-distinct, NON-blocking panel pinned to the TOP of the
 * formulation (never a modal). When indicators exist they render with their
 * type + source and any linked factors. When NO indicators exist, we render
 * `risk.understanding` VERBATIM — the backend's not-a-risk-assessment statement.
 * This component never synthesizes "no risk" / "low risk" / "safe" or any score.
 */
export function RiskPanel({ risk }: { risk: RiskFormulation }) {
    const hasIndicators = risk.indicators && risk.indicators.length > 0;

    return (
        <div
            className={`rounded-2xl border px-5 py-4 ${hasIndicators ? "bg-amber-50 border-amber-200" : "bg-stone-50 border-stone-200"}`}
            role="region"
            aria-label="Risk formulation"
        >
            <div className="flex items-center gap-2 mb-3">
                <span className={`material-symbols-outlined text-[20px] ${hasIndicators ? "text-amber-600" : "text-stone-400"}`}>
                    {hasIndicators ? "warning" : "shield"}
                </span>
                <h3 className={`text-[10px] font-bold uppercase tracking-widest ${hasIndicators ? "text-amber-800" : "text-stone-400"}`}>
                    Risk Formulation
                </h3>
            </div>

            {hasIndicators && (
                <div className="flex flex-wrap gap-2 mb-3">
                    {risk.indicators.map((indicator, i) => (
                        <IndicatorChip key={i} indicator={indicator} />
                    ))}
                </div>
            )}

            {/*
             * `understanding` is the source of truth for the narrative. When no
             * indicators are present it is the backend-authored not-a-risk-
             * assessment statement and is shown verbatim — we never substitute
             * our own wording here.
             */}
            {risk.understanding && (
                <p className={`text-sm font-light leading-relaxed ${hasIndicators ? "text-amber-900" : "text-stone-600"}`}>
                    {risk.understanding}
                </p>
            )}

            {hasIndicators && risk.linked_factor_ids && risk.linked_factor_ids.length > 0 && (
                <div className="mt-3 pt-3 border-t border-amber-200/70">
                    <p className="text-[10px] font-bold text-amber-700 uppercase tracking-widest mb-1.5">
                        Linked formulation factors
                    </p>
                    <p className="text-xs text-amber-700 font-light">
                        {risk.linked_factor_ids.length} related factor
                        {risk.linked_factor_ids.length === 1 ? "" : "s"} in this formulation.
                    </p>
                </div>
            )}
        </div>
    );
}

function IndicatorChip({ indicator }: { indicator: RiskIndicator }) {
    const label = RISK_TYPE_LABELS[indicator.type] ?? indicator.type;
    const source = RISK_SOURCE_LABELS[indicator.source] ?? indicator.source;
    const tooltip = [source, indicator.detail].filter(Boolean).join(" — ");

    const inner = (
        <span
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border bg-white text-amber-800 border-amber-200"
            title={tooltip || undefined}
        >
            <span className="material-symbols-outlined text-[14px]">warning</span>
            {label}
            <span className="text-[10px] font-normal text-amber-500 uppercase tracking-wide">{source}</span>
        </span>
    );

    // A session-sourced indicator links to that session for context.
    if (indicator.session_id) {
        return (
            <Link href={`/session?id=${indicator.session_id}`} className="hover:opacity-80 transition-opacity">
                {inner}
            </Link>
        );
    }
    return inner;
}
