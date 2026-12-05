"use client";

import React, { useState } from "react";
import {
  PrecedentMatch,
  PrecedentSourceType,
  PrecedentTriageResult,
} from "@/lib/types";
import { GitBranchIcon, SparklesIcon } from "@/components/Icons";

interface PrecedentFinderWidgetProps {
  ticketId: string;
  data: PrecedentTriageResult | null;
  loading: boolean;
  onUseInReply: (match: PrecedentMatch) => void;
}

const SOURCE_META: Record<
  PrecedentSourceType,
  { label: string; badge: string }
> = {
  active_case: {
    label: "Active Peer Case",
    badge: "bg-red-50 text-red-700 border-red-200",
  },
  known_bug: {
    label: "Known Bug",
    badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  playbook: {
    label: "Playbook",
    badge: "bg-[#eef4ff] text-[#0176d3] border-[#c9dfff]",
  },
  past_case: {
    label: "Past Case",
    badge: "bg-[#ebf7ee] text-[#2e844a] border-[#b7e1c2]",
  },
};

export function PrecedentFinderWidget({
  ticketId,
  data,
  loading,
  onUseInReply,
}: PrecedentFinderWidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<"all" | PrecedentSourceType>("all");
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  const [feedbackByMatch, setFeedbackByMatch] = useState<
    Record<string, "helpful" | "link_duplicate" | "flag_gap">
  >({});

  const matches = data?.matches || [];
  const filteredMatches =
    filter === "all"
      ? matches
      : matches.filter((m) => m.sourceType === filter);

  async function handleFeedback(
    precedentId: string,
    type: "helpful" | "link_duplicate" | "flag_gap"
  ) {
    setFeedbackByMatch((prev) => ({ ...prev, [precedentId]: type }));
    await fetch("/api/precedents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "feedback",
        feedback: { ticketId, precedentId, type },
      }),
    }).catch(() => {});
  }

  return (
    <div className="shrink-0 rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Bottom-Right Widget Header (Always Visible) */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3.5 py-2.5 bg-white hover:bg-[#f8fafc] flex items-center justify-between gap-2 text-left transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-5 h-5 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] flex items-center justify-center shrink-0">
            <GitBranchIcon className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#181818] truncate">
              Case Intelligence &amp; Precedents
            </div>
            <div className="text-[10px] text-[#706e6b] truncate">
              {loading
                ? "Analyzing signals & repositories..."
                : data
                ? `${data.counts.active_case} Active • ${data.counts.known_bug} Bug • ${data.counts.playbook} Playbook • ${data.counts.past_case} Past`
                : "Auto-populated on case open"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {data && data.counts.active_case > 0 && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
              {data.counts.active_case} Live
            </span>
          )}
          <span className="text-[11px] font-semibold text-[#0176d3] px-2 py-0.5 rounded border border-[#dddbda] bg-[#fafaf9]">
            {expanded ? "Collapse ▼" : "Expand ▲"}
          </span>
        </div>
      </button>

      {/* Expanded Precedent Workspace */}
      {expanded && (
        <div className="border-t border-[#e5e5e5] bg-[#fafaf9] flex flex-col max-h-[46vh] min-h-[220px] animate-panel-in">
          {loading ? (
            <div className="p-4 space-y-2.5">
              <div className="text-xs font-medium text-[#0176d3] flex items-center gap-1.5">
                <SparklesIcon className="w-3.5 h-3.5" />
                Extracting signals &amp; searching 4 repositories...
              </div>
              <div className="h-2.5 rounded slds-shimmer w-4/5" />
              <div className="h-2.5 rounded slds-shimmer w-3/5" />
            </div>
          ) : data ? (
            <>
              {/* Stage 1: Extracted Signals Strip */}
              <div className="shrink-0 px-3.5 py-2 bg-white border-b border-[#ecebea] flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-[#706e6b]">
                  Signals:
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#eef4ff] text-[#014486] border border-[#c9dfff] font-medium">
                  {data.signals.component}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#f3f3f3] text-[#3e3e3c] border border-[#dddbda] font-mono">
                  {data.signals.version}
                </span>
              </div>

              {/* Filter Tabs */}
              <div className="shrink-0 px-3 py-1.5 bg-white border-b border-[#ecebea] flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { key: "all", label: `All (${matches.length})` },
                    {
                      key: "active_case",
                      label: `Active (${data.counts.active_case})`,
                    },
                    {
                      key: "known_bug",
                      label: `Bugs (${data.counts.known_bug})`,
                    },
                    {
                      key: "playbook",
                      label: `Playbooks (${data.counts.playbook})`,
                    },
                    {
                      key: "past_case",
                      label: `Past (${data.counts.past_case})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 transition-colors ${
                      filter === tab.key
                        ? "bg-[#0176d3] text-white"
                        : "bg-[#f3f3f3] text-[#444444] hover:bg-[#e5e5e5]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Scrollable Ranked Precedent Cards */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
                {data.lowConfidenceNotice && (
                  <div className="rounded border border-[#f5d576] bg-[#fef7e0] px-2.5 py-1.5 text-[11px] text-[#5c4813]">
                    {data.lowConfidenceNotice}
                  </div>
                )}

                {filteredMatches.map((match) => {
                  const meta = SOURCE_META[match.sourceType];
                  const isOpen = openMatchId === match.id;
                  const fb = feedbackByMatch[match.id];

                  return (
                    <div
                      key={match.id}
                      className="rounded border border-[#dddbda] bg-white overflow-hidden shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMatchId(isOpen ? null : match.id)
                        }
                        className="w-full px-3 py-2 text-left hover:bg-[#f8fafc] transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${meta.badge}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[10px] font-mono text-[#706e6b] shrink-0">
                              {match.id}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-[#0176d3] shrink-0">
                            {match.confidence}% match
                          </span>
                        </div>

                        <div className="text-xs font-semibold text-[#181818] leading-snug">
                          {match.title}
                        </div>

                        <div className="text-[10px] text-[#706e6b]">
                          {match.whyMatched}
                        </div>

                        {(match.versionMismatch || match.unverifiedWarning) && (
                          <div className="text-[10px] font-medium text-[#8c6800] bg-[#fef7e0] border border-[#f5d576] rounded px-2 py-0.5">
                            {match.versionMismatch || match.unverifiedWarning}
                          </div>
                        )}
                      </button>

                      {isOpen && (
                        <div className="px-3 pb-2.5 pt-2 border-t border-[#ecebea] bg-[#fafaf9] space-y-2 animate-panel-in">
                          <p className="text-[11px] text-[#3e3e3c] leading-relaxed">
                            {match.summary}
                          </p>

                          {match.ownerOrTeam && (
                            <div className="text-[10px] text-[#014486] font-medium">
                              Investigating TSR: {match.ownerOrTeam}
                            </div>
                          )}

                          {match.steps.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                                Recommended Next Steps
                              </div>
                              <ul className="space-y-1">
                                {match.steps.map((step) => (
                                  <li
                                    key={step}
                                    className="text-[11px] text-[#181818] flex items-start gap-1.5"
                                  >
                                    <span className="text-[#0176d3]">•</span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[#ecebea]">
                            <button
                              type="button"
                              onClick={() => onUseInReply(match)}
                              className="px-2.5 py-1 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-[10px] font-semibold transition-colors"
                            >
                              Use in Reply
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(match.id, "helpful")
                                }
                                className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors ${
                                  fb === "helpful"
                                    ? "bg-[#ebf7ee] text-[#2e844a] border-[#b7e1c2]"
                                    : "bg-white text-[#444444] border-[#dddbda] hover:bg-[#f3f3f3]"
                                }`}
                              >
                                {fb === "helpful" ? "✓ Helpful" : "Helpful"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(match.id, "link_duplicate")
                                }
                                className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors ${
                                  fb === "link_duplicate"
                                    ? "bg-[#eef4ff] text-[#0176d3] border-[#c9dfff]"
                                    : "bg-white text-[#444444] border-[#dddbda] hover:bg-[#f3f3f3]"
                                }`}
                              >
                                {fb === "link_duplicate"
                                  ? "✓ Linked"
                                  : "Link Case"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleFeedback(match.id, "flag_gap")
                                }
                                className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors ${
                                  fb === "flag_gap"
                                    ? "bg-[#fef7e0] text-[#8c6800] border-[#f5d576]"
                                    : "bg-white text-[#444444] border-[#dddbda] hover:bg-[#f3f3f3]"
                                }`}
                              >
                                {fb === "flag_gap" ? "✓ Flagged" : "Flag Gap"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
