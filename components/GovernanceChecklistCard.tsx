"use client";

import React from "react";
import { AnalysisResult, TrapFinding, TrapId } from "@/lib/types";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from "@/components/Icons";

interface CoreParameterSpec {
  id: TrapId;
  label: string;
  description: string;
}

const CORE_PARAMETERS: CoreParameterSpec[] = [
  {
    id: "hallucination",
    label: "Hallucination",
    description: "Verified commands & versions",
  },
  {
    id: "context_collapse",
    label: "Context Collapse",
    description: "Pinned environment constraints",
  },
  {
    id: "empathy_gap",
    label: "Empathy Gap",
    description: "Tone & client sentiment fit",
  },
  {
    id: "documentation_gap",
    label: "Documentation Gap",
    description: "Approved SOPs & escalation paths",
  },
  {
    id: "confirmation_bias",
    label: "Confirmation Bias",
    description: "Objective root-cause framing",
  },
];

const CORE_IDS = new Set<TrapId>(CORE_PARAMETERS.map((p) => p.id));

const SEVERITY_BADGE: Record<string, string> = {
  critical: "bg-red-100 text-red-800 border-red-300",
  high: "bg-orange-100 text-orange-800 border-orange-300",
  medium: "bg-amber-100 text-amber-800 border-amber-300",
  low: "bg-slate-100 text-slate-700 border-slate-200",
};

interface GovernanceChecklistCardProps {
  analysis: AnalysisResult | null;
  checking: boolean;
  checksEnabled: boolean;
  hasDraftText: boolean;
  onRunCheck: () => void;
  expandedTraps: Record<string, boolean>;
  onToggleTrap: (trapId: TrapId) => void;
  smeRequested: boolean;
  onRequestSme: () => void;
}

export function GovernanceChecklistCard({
  analysis,
  checking,
  checksEnabled,
  hasDraftText,
  onRunCheck,
  expandedTraps,
  onToggleTrap,
  smeRequested,
  onRequestSme,
}: GovernanceChecklistCardProps) {
  const trapsById = new Map<TrapId, TrapFinding>();
  if (analysis) {
    for (const t of analysis.traps) {
      trapsById.set(t.trapId, t);
    }
  }

  const coreFailedCount = CORE_PARAMETERS.filter((p) =>
    trapsById.has(p.id)
  ).length;
  const corePassedCount = analysis
    ? CORE_PARAMETERS.length - coreFailedCount
    : 0;

  const dataLeakageTrap = trapsById.get("data_leakage");
  const internalGoogleTrap = trapsById.get("internal_google_ref");
  const extraTraps = (analysis?.traps || []).filter(
    (t) =>
      !CORE_IDS.has(t.trapId) &&
      t.trapId !== "data_leakage" &&
      t.trapId !== "internal_google_ref"
  );

  const ranSecretsTool = Boolean(
    analysis?.toolsExecuted?.includes("checkSecretsAndLeakageTool") ||
      analysis?.source === "gemini" ||
      dataLeakageTrap
  );
  const ranInternalGoogleTool = Boolean(
    analysis?.toolsExecuted?.includes("checkInternalGoogleRefsTool") ||
      analysis?.source === "gemini" ||
      internalGoogleTrap
  );
  const ranGeminiReview = analysis?.source === "gemini";
  const hasAdditionalChecks = Boolean(
    analysis &&
      (ranSecretsTool ||
        ranInternalGoogleTool ||
        ranGeminiReview ||
        analysis.groundedSource ||
        extraTraps.length > 0)
  );

  const totalFailed = analysis?.traps.length || 0;

  return (
    <div className="rounded border border-[#dddbda] bg-white p-3 space-y-2.5 shadow-xs">
      {/* Checklist Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ShieldCheckIcon className="w-3.5 h-3.5 text-[#0176d3]" />
          <span className="text-xs font-bold text-[#181818]">
            Governance Checklist (5 Parameters)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {checksEnabled && hasDraftText && !checking && (
            <button
              type="button"
              onClick={onRunCheck}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#0176d3] bg-[#eef4ff] hover:bg-[#dce9ff] text-[#0176d3] transition-colors"
            >
              Check Draft
            </button>
          )}

          {!checksEnabled ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#fef7e0] text-[#8c6800] border border-[#f5d576]">
              Off
            </span>
          ) : checking ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#eef4ff] text-[#0176d3] border border-[#c9dfff]">
              Checking...
            </span>
          ) : !analysis ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f3f3f3] text-[#706e6b] border border-[#dddbda]">
              Pending
            </span>
          ) : totalFailed === 0 ? (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#ebf7ee] text-[#2e844a] border border-[#b7e1c2]">
              {corePassedCount}/5 Passed
            </span>
          ) : (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
              {totalFailed} Failed
            </span>
          )}
        </div>
      </div>

      {/* 5 Core Parameters List */}
      <div className="space-y-1.5">
        {CORE_PARAMETERS.map((param, idx) => {
          const finding = trapsById.get(param.id);
          const isFailed = Boolean(finding);
          const isPassed = Boolean(analysis && !finding && !checking);
          const isOpen = isFailed && (expandedTraps[param.id] ?? true);

          if (isFailed && finding) {
            return (
              <div
                key={param.id}
                className="rounded border border-red-300 bg-red-50/90 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => onToggleTrap(param.id)}
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-red-100/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-red-900 truncate">
                        {idx + 1}. {param.label}
                      </div>
                      <div className="text-[10px] text-red-700 truncate">
                        {finding.title}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                        SEVERITY_BADGE[finding.severity] || SEVERITY_BADGE.high
                      }`}
                    >
                      {finding.severity}
                    </span>
                    <span className="text-[10px] text-red-700">
                      {isOpen ? "▲" : "▼"}
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-2.5 pb-2.5 pt-1.5 border-t border-red-200 bg-white/80 space-y-1.5">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {finding.plainAlert}
                    </p>
                    {finding.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-red-50 border border-red-200 rounded px-2 py-1 break-all">
                        Match: &ldquo;{finding.evidenceSpan}&rdquo;
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                      <div className="text-[10px] text-[#0176d3] flex items-center gap-1 font-medium">
                        <UserCheckIcon className="w-3 h-3" />
                        <span>SME: {finding.smeRole}</span>
                      </div>
                      {finding.detectedByTool && (
                        <span className="text-[10px] font-mono text-[#706e6b] bg-[#fafaf9] border border-[#ecebea] rounded px-1.5 py-0.5">
                          {finding.detectedByTool}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              key={param.id}
              className={`rounded border px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors ${
                isPassed
                  ? "border-[#b7e1c2] bg-[#ebf7ee]/70"
                  : checking
                  ? "border-[#c9dfff] bg-[#eef4ff]/60"
                  : "border-[#ecebea] bg-[#fafaf9]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isPassed ? (
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                ) : checking ? (
                  <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                    <span className="w-2 h-2 rounded-full bg-[#0176d3] animate-pulse" />
                  </span>
                ) : (
                  <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full border border-[#b0adab]" />
                  </span>
                )}
                <div className="min-w-0">
                  <div
                    className={`text-[11px] font-semibold truncate ${
                      isPassed ? "text-[#1e5c31]" : "text-[#181818]"
                    }`}
                  >
                    {idx + 1}. {param.label}
                  </div>
                  <div className="text-[10px] text-[#706e6b] truncate">
                    {param.description}
                  </div>
                </div>
              </div>

              <span
                className={`text-[10px] font-semibold shrink-0 ${
                  isPassed
                    ? "text-[#2e844a]"
                    : checking
                    ? "text-[#0176d3]"
                    : "text-[#706e6b]"
                }`}
              >
                {isPassed
                  ? "Passed"
                  : checking
                  ? "Checking..."
                  : checksEnabled
                  ? "Ready"
                  : "Skipped"}
              </span>
            </div>
          );
        })}
      </div>

      {/* Additional Checks Section (shown whenever additional checks were made) */}
      {hasAdditionalChecks && analysis && (
        <div className="pt-2 border-t border-[#ecebea] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
              Additional Checks Made
            </span>
            {analysis.recommendedSmes.length > 0 && (
              <button
                type="button"
                onClick={onRequestSme}
                disabled={smeRequested}
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-all ${
                  smeRequested
                    ? "bg-[#ebf7ee] text-[#2e844a] border-[#b7e1c2]"
                    : "bg-white hover:bg-[#f3f3f3] text-[#0176d3] border-[#dddbda]"
                }`}
              >
                {smeRequested
                  ? `✓ Routed to ${analysis.recommendedSmes[0]}`
                  : `Route: ${analysis.recommendedSmes[0]}`}
              </button>
            )}
          </div>

          {/* Additional Check: Internal Google Links & Tools (go/, b/, g3doc) */}
          {ranInternalGoogleTool &&
            (internalGoogleTrap ? (
              <div className="rounded border border-red-300 bg-red-50/90 overflow-hidden shadow-xs">
                <button
                  type="button"
                  onClick={() => onToggleTrap("internal_google_ref")}
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-red-100/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-red-900 truncate">
                        Internal Google Links (go/, b/, g3doc)
                      </div>
                      <div className="text-[10px] text-red-700 truncate">
                        {internalGoogleTrap.title}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                      SEVERITY_BADGE[internalGoogleTrap.severity] ||
                      SEVERITY_BADGE.critical
                    }`}
                  >
                    {internalGoogleTrap.severity}
                  </span>
                </button>
                {(expandedTraps["internal_google_ref"] ?? true) && (
                  <div className="px-2.5 pb-2 pt-1.5 border-t border-red-200 bg-white/80 space-y-1">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {internalGoogleTrap.plainAlert}
                    </p>
                    {internalGoogleTrap.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-red-50 border border-red-200 rounded px-2 py-1 break-all">
                        Match: &ldquo;{internalGoogleTrap.evidenceSpan}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-[#b7e1c2] bg-[#ebf7ee]/70 px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                  <span className="text-[11px] font-semibold text-[#1e5c31] truncate">
                    Internal Google Links (go/, b/, g3doc)
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-[#2e844a] shrink-0">
                  Passed
                </span>
              </div>
            ))}

          {/* Additional Check: Data Leakage & Secrets Scan */}
          {ranSecretsTool &&
            (dataLeakageTrap ? (
              <div className="rounded border border-red-300 bg-red-50/90 overflow-hidden shadow-xs">
                <button
                  type="button"
                  onClick={() => onToggleTrap("data_leakage")}
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-red-100/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-red-900 truncate">
                        Data Leakage &amp; Secrets Scan
                      </div>
                      <div className="text-[10px] text-red-700 truncate">
                        {dataLeakageTrap.title}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                      SEVERITY_BADGE[dataLeakageTrap.severity] ||
                      SEVERITY_BADGE.critical
                    }`}
                  >
                    {dataLeakageTrap.severity}
                  </span>
                </button>
                {(expandedTraps["data_leakage"] ?? true) && (
                  <div className="px-2.5 pb-2 pt-1.5 border-t border-red-200 bg-white/80 space-y-1">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {dataLeakageTrap.plainAlert}
                    </p>
                    {dataLeakageTrap.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-red-50 border border-red-200 rounded px-2 py-1 break-all">
                        Match: &ldquo;{dataLeakageTrap.evidenceSpan}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-[#b7e1c2] bg-[#ebf7ee]/70 px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                  <span className="text-[11px] font-semibold text-[#1e5c31] truncate">
                    Data Leakage &amp; Secrets Scan
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-[#2e844a] shrink-0">
                  Passed
                </span>
              </div>
            ))}

          {/* Additional Check: Gemini AI Governance Review */}
          {ranGeminiReview && (
            <div className="rounded border border-[#b7e1c2] bg-[#ebf7ee]/70 px-2.5 py-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                <span className="text-[11px] font-semibold text-[#1e5c31] truncate">
                  AI Governance Review ({analysis.modelUsed || "gemini-3.5-flash-lite"})
                </span>
              </div>
              <span className="text-[10px] font-semibold text-[#2e844a] shrink-0">
                Completed
              </span>
            </div>
          )}

          {/* Additional Check: Any non-core trap findings surfaced dynamically */}
          {extraTraps.map((trap) => (
            <div
              key={trap.trapId}
              className="rounded border border-red-300 bg-red-50/90 px-2.5 py-2 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-red-900">
                  {trap.title}
                </span>
                <span
                  className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                    SEVERITY_BADGE[trap.severity] || SEVERITY_BADGE.medium
                  }`}
                >
                  {trap.severity}
                </span>
              </div>
              <p className="text-[11px] text-red-950">{trap.plainAlert}</p>
            </div>
          ))}

          {/* Grounded Runbook Source */}
          {analysis.groundedSource && (
            <div className="text-[10px] text-[#014486] bg-[#eef4ff] border border-[#c9dfff] rounded px-2.5 py-1.5">
              <strong>Runbook Grounding:</strong> {analysis.groundedSource}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
