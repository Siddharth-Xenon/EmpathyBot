"use client";

import { useState } from "react";
import type { PreSessionBrief } from "../../../lib/types/api";

const RISK_LABELS: Record<string, string> = {
  SI: "Suicidal Ideation",
  SH: "Self-Harm",
  abuse_history: "Abuse History",
  substance_use: "Substance Use",
};

/** Skeleton shimmer shown while the brief is loading. */
export function PreSessionBriefSkeleton() {
  return (
    <div className="mb-6 rounded-2xl border border-stone-100 bg-white shadow-subtle overflow-hidden animate-pulse">
      <div className="px-6 py-4 border-b border-stone-50 flex items-center gap-3">
        <div className="size-5 rounded bg-stone-100" />
        <div className="h-4 w-40 rounded bg-stone-100" />
      </div>
      <div className="p-6 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-16 rounded bg-stone-100" />
              <div className="h-4 w-28 rounded bg-stone-50" />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <div className="h-3 w-24 rounded bg-stone-100" />
          <div className="h-4 w-full rounded bg-stone-50" />
          <div className="h-4 w-3/4 rounded bg-stone-50" />
        </div>
      </div>
    </div>
  );
}

interface Props {
  brief: PreSessionBrief;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export default function PreSessionBriefCard({ brief, onRefresh, isRefreshing }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const hasRisk = brief.risk_history && brief.risk_history.flags.length > 0;

  return (
    <div
      id="pre-session-brief-card"
      className="mb-6 rounded-2xl border border-stone-100 bg-white shadow-subtle overflow-hidden transition-all duration-300"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-stone-50 flex items-center justify-between">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-2 text-sm font-medium text-stone-700 hover:text-stone-900 transition-colors"
        >
          <span className="material-symbols-outlined text-[20px] text-sage-text">
            clinical_notes
          </span>
          Pre-Session Brief
          <span
            className={`material-symbols-outlined text-[16px] text-stone-300 transition-transform duration-200 ${
              collapsed ? "-rotate-90" : ""
            }`}
          >
            expand_more
          </span>
        </button>
        <div className="flex items-center gap-2">
          {brief.treatment_context?.modality && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-sage-light text-sage-text">
              {brief.treatment_context.modality}
            </span>
          )}
          {brief.treatment_context?.session_count != null && (
            <span className="text-[11px] text-stone-400 font-light">
              Session #{brief.treatment_context.session_count + 1}
            </span>
          )}
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isRefreshing}
              className="p-1.5 rounded-lg text-stone-300 hover:text-stone-500 hover:bg-stone-50 transition-colors disabled:opacity-40"
              title="Regenerate brief"
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  isRefreshing ? "animate-spin" : ""
                }`}
              >
                refresh
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div
        className={`transition-all duration-300 ease-in-out ${
          collapsed ? "max-h-0 opacity-0 overflow-hidden" : "max-h-[2000px] opacity-100"
        }`}
      >
        {/* Risk Banner — always visible, never collapsed */}
        {hasRisk && (
          <div className="mx-4 mt-4 bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 flex items-start gap-3">
            <span className="material-symbols-outlined text-amber-600 text-[20px] mt-0.5 shrink-0">
              warning
            </span>
            <div>
              <p className="text-xs font-semibold text-amber-800">
                Risk History:{" "}
                {brief.risk_history!.flags
                  .map((f) => RISK_LABELS[f] || f)
                  .join(", ")}
              </p>
              {brief.risk_history!.context && (
                <p className="text-xs text-amber-700 mt-0.5 font-light">
                  {brief.risk_history!.context}
                </p>
              )}
              {brief.risk_history!.last_mentioned && (
                <p className="text-[10px] text-amber-500 mt-1">
                  Last mentioned: {brief.risk_history!.last_mentioned}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="p-6 pt-4 space-y-5">
          {/* Top row — key metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Last Session */}
            {brief.last_session && (
              <MetricTile
                label="Last Session"
                value={
                  brief.last_session.days_ago != null
                    ? `${brief.last_session.days_ago}d ago`
                    : brief.last_session.date || "—"
                }
                sublabel={brief.last_session.date || undefined}
              />
            )}

            {/* Diagnosis */}
            {brief.treatment_context?.diagnosis &&
              brief.treatment_context.diagnosis.length > 0 && (
                <MetricTile
                  label="Diagnosis"
                  value={brief.treatment_context.diagnosis[0]}
                  sublabel={
                    brief.treatment_context.diagnosis.length > 1
                      ? `+${brief.treatment_context.diagnosis.length - 1} more`
                      : undefined
                  }
                />
              )}

            {/* Homework */}
            {brief.homework_status?.assigned && (
              <MetricTile
                label="Pending Homework"
                value={brief.homework_status.assigned}
                sublabel={
                  brief.homework_status.from_session_date
                    ? `Assigned ${brief.homework_status.from_session_date}`
                    : undefined
                }
              />
            )}

            {/* Medications */}
            {brief.medications.length > 0 && (
              <MetricTile
                label="Medications"
                value={brief.medications
                  .map((m) => `${m.name}${m.dosage ? ` ${m.dosage}` : ""}`)
                  .join(", ")}
              />
            )}
          </div>

          {/* Last Session Summary */}
          {brief.last_session?.summary && (
            <div>
              <h4 className="text-[10px] font-bold text-stone-300 uppercase tracking-widest mb-2">
                Last Session Summary
              </h4>
              <p className="text-sm text-stone-600 font-light leading-relaxed">
                {brief.last_session.summary}
              </p>
            </div>
          )}

          {/* Active Threads */}
          {brief.active_threads.length > 0 && (
            <div>
              <h4 className="text-[10px] font-bold text-stone-300 uppercase tracking-widest mb-2">
                Active Therapeutic Threads
              </h4>
              <div className="flex flex-wrap gap-2">
                {brief.active_threads.map((thread, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-mist text-blue-text border border-blue-text/10"
                  >
                    <span className="size-1.5 rounded-full bg-blue-text/40" />
                    {thread}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricTile({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string;
  sublabel?: string;
}) {
  return (
    <div className="bg-stone-50/60 rounded-xl px-4 py-3 min-w-0">
      <p className="text-[10px] font-bold text-stone-300 uppercase tracking-widest mb-1 truncate">
        {label}
      </p>
      <p className="text-sm text-stone-700 font-medium truncate" title={value}>
        {value}
      </p>
      {sublabel && (
        <p className="text-[10px] text-stone-400 font-light mt-0.5 truncate">
          {sublabel}
        </p>
      )}
    </div>
  );
}
