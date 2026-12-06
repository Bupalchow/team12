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
    <div className="space-y-3">
      {/* Clean Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#e5e4e2]">
        <div className="flex items-center gap-1.5">
          <ShieldCheckIcon className="w-3.5 h-3.5 text-[#0176d3]" />
          <span className="text-xs font-semibold text-[#181818] tracking-tight">
            Governance Checklist
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {checksEnabled && hasDraftText && !checking && (
            <button
              type="button"
              onClick={onRunCheck}
              className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#eef4ff] hover:bg-[#dce9ff] text-[#0176d3] transition-colors"
            >
              Check Draft
            </button>
          )}

          {!checksEnabled ? (
            <span className="text-[10px] font-medium text-[#8c6800]">
              Off
            </span>
          ) : checking ? (
            <span className="text-[10px] font-medium text-[#0176d3] animate-pulse">
              Checking...
            </span>
          ) : !analysis ? (
            <span className="text-[10px] font-medium text-[#706e6b]">
              Pending
            </span>
          ) : totalFailed === 0 ? (
            <span className="text-[10px] font-semibold text-[#2e844a]">
              {corePassedCount}/5 Passed
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-red-600">
              {totalFailed} Issue{totalFailed === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </div>

      {/* 5 Core Parameters — Clean Containerless List */}
      <ul className="space-y-1">
        {CORE_PARAMETERS.map((param, idx) => {
          const finding = trapsById.get(param.id);
          const isFailed = Boolean(finding);
          const isPassed = Boolean(analysis && !finding && !checking);
          const isOpen = isFailed && (expandedTraps[param.id] ?? true);

          if (isFailed && finding) {
            return (
              <li
                key={param.id}
                className="rounded-md bg-red-50/80 border-l-2 border-red-500 overflow-hidden transition-all"
              >
                <button
                  type="button"
                  onClick={() => onToggleTrap(param.id)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-red-100/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-red-900 truncate">
                        {param.label}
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
                  <div className="px-2.5 pb-2 pt-1.5 border-t border-red-200/70 space-y-1.5">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {finding.plainAlert}
                    </p>
                    {finding.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-white/70 rounded px-2 py-1 break-all">
                        Match: &ldquo;{finding.evidenceSpan}&rdquo;
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                      <div className="text-[10px] text-[#0176d3] flex items-center gap-1 font-medium">
                        <UserCheckIcon className="w-3 h-3" />
                        <span>SME: {finding.smeRole}</span>
                      </div>
                      {finding.detectedByTool && (
                        <span className="text-[10px] font-mono text-[#706e6b]">
                          {finding.detectedByTool}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          }

          return (
            <li
              key={param.id}
              className="px-1 py-1.5 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isPassed ? (
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0 transition-transform duration-300 scale-100" />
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
                    style={
                      {
                        "--strike-delay": `${idx * 55}ms`,
                      } as React.CSSProperties
                    }
                    className={`text-xs font-medium truncate transition-colors duration-300 checklist-strike ${
                      isPassed
                        ? "text-[#5c7a67] checklist-strike-done"
                        : "text-[#181818]"
                    }`}
                  >
                    {param.label}
                  </div>
                  <div
                    className={`text-[10px] truncate transition-opacity duration-300 ${
                      isPassed ? "text-[#8a9b90] opacity-75" : "text-[#706e6b]"
                    }`}
                  >
                    {param.description}
                  </div>
                </div>
              </div>

              <span
                className={`text-[10px] font-medium shrink-0 transition-colors duration-300 ${
                  isPassed
                    ? "text-[#2e844a]"
                    : checking
                    ? "text-[#0176d3]"
                    : "text-[#969492]"
                }`}
              >
                {isPassed
                  ? "Clear"
                  : checking
                  ? "Checking"
                  : checksEnabled
                  ? "Ready"
                  : "Skipped"}
              </span>
            </li>
          );
        })}
      </ul>

      {/* Additional Checks Section */}
      {hasAdditionalChecks && analysis && (
        <div className="pt-2.5 border-t border-[#e5e4e2] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#706e6b]">
              Additional Checks
            </span>
            {analysis.recommendedSmes.length > 0 && (
              <button
                type="button"
                onClick={onRequestSme}
                disabled={smeRequested}
                className={`text-[10px] font-semibold px-2 py-0.5 rounded transition-all ${
                  smeRequested
                    ? "text-[#2e844a]"
                    : "text-[#0176d3] hover:bg-[#eef4ff]"
                }`}
              >
                {smeRequested
                  ? `✓ Routed to ${analysis.recommendedSmes[0]}`
                  : `Route: ${analysis.recommendedSmes[0]}`}
              </button>
            )}
          </div>

          {/* Internal Google Links & Tools */}
          {ranInternalGoogleTool &&
            (internalGoogleTrap ? (
              <div className="rounded-md bg-red-50/80 border-l-2 border-red-500 overflow-hidden">
                <button
                  type="button"
                  onClick={() => onToggleTrap("internal_google_ref")}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-red-100/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-red-900 truncate">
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
                  <div className="px-2.5 pb-2 pt-1.5 border-t border-red-200/70 space-y-1">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {internalGoogleTrap.plainAlert}
                    </p>
                    {internalGoogleTrap.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-white/70 rounded px-2 py-1 break-all">
                        Match: &ldquo;{internalGoogleTrap.evidenceSpan}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="px-1 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                  <span
                    style={{ "--strike-delay": "280ms" } as React.CSSProperties}
                    className="text-[11px] font-medium text-[#5c7a67] truncate checklist-strike checklist-strike-done"
                  >
                    Internal Google Links (go/, b/, g3doc)
                  </span>
                </div>
                <span className="text-[10px] font-medium text-[#2e844a] shrink-0">
                  Clear
                </span>
              </div>
            ))}

          {/* Data Leakage & Secrets Scan */}
          {ranSecretsTool &&
            (dataLeakageTrap ? (
              <div className="rounded-md bg-red-50/80 border-l-2 border-red-500 overflow-hidden">
                <button
                  type="button"
                  onClick={() => onToggleTrap("data_leakage")}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-red-100/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-red-900 truncate">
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
                  <div className="px-2.5 pb-2 pt-1.5 border-t border-red-200/70 space-y-1">
                    <p className="text-[11px] text-red-950 leading-relaxed">
                      {dataLeakageTrap.plainAlert}
                    </p>
                    {dataLeakageTrap.evidenceSpan && (
                      <div className="text-[10px] font-mono text-red-800 bg-white/70 rounded px-2 py-1 break-all">
                        Match: &ldquo;{dataLeakageTrap.evidenceSpan}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="px-1 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                  <span
                    style={{ "--strike-delay": "335ms" } as React.CSSProperties}
                    className="text-[11px] font-medium text-[#5c7a67] truncate checklist-strike checklist-strike-done"
                  >
                    Data Leakage &amp; Secrets Scan
                  </span>
                </div>
                <span className="text-[10px] font-medium text-[#2e844a] shrink-0">
                  Clear
                </span>
              </div>
            ))}

          {/* Gemini AI Governance Review */}
          {ranGeminiReview && (
            <div className="px-1 py-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircleIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                <span
                  style={{ "--strike-delay": "390ms" } as React.CSSProperties}
                  className="text-[11px] font-medium text-[#5c7a67] truncate checklist-strike checklist-strike-done"
                >
                  AI Governance Review ({analysis.modelUsed || "gemini-3.5-flash"})
                </span>
              </div>
              <span className="text-[10px] font-medium text-[#2e844a] shrink-0">
                Done
              </span>
            </div>
          )}

          {/* Extra Trap Findings */}
          {extraTraps.map((trap) => (
            <div
              key={trap.trapId}
              className="rounded-md bg-red-50/80 border-l-2 border-red-500 px-2.5 py-2 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-red-900">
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
            <div className="text-[10px] text-[#014486] pt-1">
              <strong>Runbook Grounding:</strong> {analysis.groundedSource}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
