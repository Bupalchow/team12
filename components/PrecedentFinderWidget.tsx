"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  PrecedentMatch,
  PrecedentSourceType,
  PrecedentTriageResult,
} from "@/lib/types";
import { GitBranchIcon, SendIcon, SparklesIcon } from "@/components/Icons";

interface AgentChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface PrecedentFinderWidgetProps {
  ticketId: string;
  data: PrecedentTriageResult | null;
  loading: boolean;
  onUseInReply: (match: PrecedentMatch) => void;
  onUseAgentText?: (text: string) => void;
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

const QUICK_QUESTIONS = [
  "Summarize the top fix & next steps",
  "Are there any active peer cases?",
  "Any version drift or legacy warnings?",
  "Which engineering bug is linked?",
];

let agentMsgSeq = 0;
function nextAgentMsgId(prefix: string) {
  agentMsgSeq += 1;
  return `${prefix}-${agentMsgSeq}`;
}

export function PrecedentFinderWidget({
  ticketId,
  data,
  loading,
  onUseInReply,
  onUseAgentText,
}: PrecedentFinderWidgetProps) {
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | PrecedentSourceType>("all");
  const [feedbackByMatch, setFeedbackByMatch] = useState<
    Record<string, "helpful" | "link_duplicate" | "flag_gap">
  >({});

  const [chatByTicket, setChatByTicket] = useState<
    Record<string, AgentChatMsg[]>
  >({});
  const [agentInput, setAgentInput] = useState("");
  const [askingAgent, setAskingAgent] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!overlayOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOverlayOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overlayOpen]);

  const matches = data?.matches || [];
  const filteredMatches =
    filter === "all"
      ? matches
      : matches.filter((m) => m.sourceType === filter);

  const defaultGreeting: AgentChatMsg = {
    id: `greet-${ticketId}`,
    role: "assistant",
    text: data
      ? `I analyzed ${ticketId} (${data.signals.component} • ${data.signals.version}) and retrieved ${data.counts.active_case} Active Case(s), ${data.counts.known_bug} Bug(s), ${data.counts.playbook} Playbook(s), and ${data.counts.past_case} Past Case(s). Ask me anything about these precedents or next steps.`
      : `Analyzing ${ticketId} across all 4 repositories...`,
  };

  const ticketChat = chatByTicket[ticketId] || [defaultGreeting];

  useEffect(() => {
    if (overlayOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [ticketChat.length, askingAgent, overlayOpen]);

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

  async function handleAskAgent(questionText?: string) {
    const q = (questionText ?? agentInput).trim();
    if (!q || !data || askingAgent) return;

    const userMsg: AgentChatMsg = {
      id: nextAgentMsgId("u"),
      role: "user",
      text: q,
    };
    const nextHistory = [...ticketChat, userMsg];
    setChatByTicket((prev) => ({ ...prev, [ticketId]: nextHistory }));
    if (!questionText) setAgentInput("");
    setAskingAgent(true);

    try {
      const res = await fetch("/api/precedents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "chat",
          triage: data,
          history: ticketChat.slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          question: q,
        }),
      });
      const json = await res.json();
      const assistantMsg: AgentChatMsg = {
        id: nextAgentMsgId("a"),
        role: "assistant",
        text:
          json.reply ||
          "I could not retrieve an answer right now. Please review the precedent cards on the left.",
      };
      setChatByTicket((prev) => ({
        ...prev,
        [ticketId]: [...nextHistory, assistantMsg],
      }));
    } finally {
      setAskingAgent(false);
    }
  }

  return (
    <>
      {/* COMPACT BOTTOM-RIGHT SCROLLABLE WIDGET */}
      <div className="shrink-0 rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white shadow-sm overflow-hidden flex flex-col">
        {/* Header with Expand to Full-Page Overlay button */}
        <div className="shrink-0 px-3.5 py-2 border-b border-[#e5e5e5] bg-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] flex items-center justify-center shrink-0">
              <GitBranchIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#181818] truncate">
                Similar Cases &amp; Playbooks
              </div>
              <div className="text-[10px] text-[#706e6b] truncate">
                {loading
                  ? "Searching repositories..."
                  : data
                  ? `${data.counts.active_case} Active • ${data.counts.known_bug} Bug • ${data.counts.playbook} Playbook • ${data.counts.past_case} Past`
                  : "Auto-populated"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOverlayOpen(true)}
            className="shrink-0 px-2.5 py-1 rounded border border-[#0176d3] bg-[#eef4ff] hover:bg-[#dce9ff] active:scale-[0.97] text-[11px] font-semibold text-[#0176d3] transition-all"
          >
            ⤢ Expand
          </button>
        </div>

        {/* Small Scrollable List */}
        <div className="max-h-[168px] overflow-y-auto p-2.5 space-y-1.5 bg-[#fafaf9]">
          {loading ? (
            <div className="p-2 space-y-2">
              <div className="text-[11px] font-medium text-[#0176d3] flex items-center gap-1.5">
                <SparklesIcon className="w-3.5 h-3.5" />
                Finding similar cases, bugs &amp; playbooks...
              </div>
              <div className="h-2 rounded slds-shimmer w-4/5" />
              <div className="h-2 rounded slds-shimmer w-3/5" />
            </div>
          ) : matches.length === 0 ? (
            <div className="text-[11px] text-[#706e6b] text-center py-3">
              No similar precedents found yet.
            </div>
          ) : (
            matches.map((match) => {
              const meta = SOURCE_META[match.sourceType];
              return (
                <div
                  key={match.id}
                  onClick={() => setOverlayOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOverlayOpen(true);
                    }
                  }}
                  className="rounded border border-[#dddbda] bg-white hover:border-[#0176d3] hover:bg-[#f8fafc] px-2.5 py-2 cursor-pointer transition-colors space-y-1"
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
                      {match.confidence}%
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-[#181818] truncate">
                    {match.title}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* FULL-PAGE CONVERSATIONAL OVERLAY MODAL */}
      {overlayOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 animate-panel-in"
          onClick={() => setOverlayOpen(false)}
        >
          <div
            className="w-full max-w-6xl h-[90vh] rounded-lg border border-[#dddbda] border-t-[4px] border-t-[#0176d3] bg-white shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Overlay Header */}
            <div className="shrink-0 px-5 py-3 border-b border-[#e5e5e5] bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] flex items-center justify-center">
                  <GitBranchIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#181818]">
                      Case Intelligence &amp; Precedent Finder
                    </h2>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#f3f3f3] border border-[#dddbda] text-[#706e6b]">
                      {ticketId}
                    </span>
                  </div>
                  <p className="text-xs text-[#706e6b]">
                    Explore matched precedents on the left and chat with the Triage Agent on the right
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOverlayOpen(false)}
                className="px-3 py-1.5 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] text-xs font-semibold text-[#181818] transition-colors"
              >
                ✕ Close
              </button>
            </div>

            {/* 2-Pane Body: Left Precedents (7 cols) + Right Conversational Triage Agent (5 cols) */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
              {/* LEFT PANE: Signals + Filters + Ranked Precedent Cards */}
              <div className="lg:col-span-7 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-[#e5e5e5] bg-[#f3f3f3]">
                {data && (
                  <>
                    <div className="shrink-0 px-4 py-2 bg-[#fafaf9] border-b border-[#e5e5e5] flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                        Signals:
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#eef4ff] text-[#014486] border border-[#c9dfff] font-semibold text-[11px]">
                        {data.signals.component}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white text-[#181818] border border-[#dddbda] font-mono text-[11px]">
                        {data.signals.version}
                      </span>
                    </div>

                    <div className="shrink-0 px-4 py-2 bg-white border-b border-[#e5e5e5] flex flex-wrap items-center gap-1.5">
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
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                            filter === tab.key
                              ? "bg-[#0176d3] text-white"
                              : "bg-[#f3f3f3] text-[#444444] hover:bg-[#e5e5e5]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                  {data?.lowConfidenceNotice && (
                    <div className="rounded-lg border border-[#f5d576] bg-[#fef7e0] px-3.5 py-2.5 text-xs text-[#5c4813]">
                      <strong>Novel Issue Guardrail:</strong>{" "}
                      {data.lowConfidenceNotice}
                    </div>
                  )}

                  {filteredMatches.map((match) => {
                    const meta = SOURCE_META[match.sourceType];
                    const fb = feedbackByMatch[match.id];

                    return (
                      <div
                        key={match.id}
                        className="rounded-lg border border-[#dddbda] bg-white p-3.5 shadow-xs space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${meta.badge}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-xs font-mono text-[#706e6b]">
                              {match.id}
                            </span>
                            <span className="text-[11px] text-[#706e6b] truncate">
                              • {match.status}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#0176d3] shrink-0">
                            {match.confidence}% match
                          </span>
                        </div>

                        <h3 className="text-sm font-bold text-[#181818]">
                          {match.title}
                        </h3>

                        <div className="text-[11px] text-[#014486] bg-[#eef4ff] border border-[#c9dfff] rounded px-2.5 py-1.5">
                          <strong>Why this matched:</strong> {match.whyMatched}
                        </div>

                        {(match.versionMismatch || match.unverifiedWarning) && (
                          <div className="text-[11px] font-medium text-[#8c6800] bg-[#fef7e0] border border-[#f5d576] rounded px-2.5 py-1.5">
                            {match.versionMismatch || match.unverifiedWarning}
                          </div>
                        )}

                        <p className="text-xs text-[#3e3e3c] leading-relaxed">
                          {match.summary}
                        </p>

                        {match.ownerOrTeam && (
                          <div className="text-[11px] text-[#0176d3] font-semibold">
                            Investigating TSR: {match.ownerOrTeam}
                          </div>
                        )}

                        {match.steps.length > 0 && (
                          <div className="rounded border border-[#ecebea] bg-[#fafaf9] p-2.5 space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                              Actionable Steps
                            </div>
                            <ul className="space-y-1">
                              {match.steps.map((step) => (
                                <li
                                  key={step}
                                  className="text-xs text-[#181818] flex items-start gap-1.5"
                                >
                                  <span className="text-[#0176d3]">•</span>
                                  <span>{step}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#ecebea] flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onUseInReply(match);
                              setOverlayOpen(false);
                            }}
                            className="px-3 py-1 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-[11px] font-semibold transition-colors"
                          >
                            Use in Reply
                          </button>

                          <div className="flex items-center gap-1.5">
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
                    );
                  })}
                </div>
              </div>

              {/* RIGHT PANE: Conversational Triage Agent */}
              <div className="lg:col-span-5 flex flex-col min-h-0 bg-white">
                <div className="shrink-0 px-4 py-2.5 border-b border-[#e5e5e5] bg-[#fafaf9] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SparklesIcon className="w-4 h-4 text-[#0176d3]" />
                    <span className="text-xs font-bold text-[#181818]">
                      Triage Assistant Chat
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#eef4ff] text-[#0176d3] border border-[#c9dfff]">
                    Grounded in 4 Repos
                  </span>
                </div>

                {/* Quick-ask chips */}
                <div className="shrink-0 px-3.5 py-2 border-b border-[#ecebea] bg-white flex flex-wrap gap-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={askingAgent || !data}
                      onClick={() => handleAskAgent(q)}
                      className="text-[10px] font-medium px-2 py-1 rounded-full border border-[#c9dfff] bg-[#eef4ff] hover:bg-[#dce9ff] text-[#014486] disabled:opacity-50 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {/* Chat Thread */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#fafaf9]">
                  {ticketChat.map((msg) => {
                    const isUser = msg.role === "user";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isUser ? "items-end" : "items-start"
                        } animate-message-in`}
                      >
                        <div
                          className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                            isUser
                              ? "rounded-br-none bg-[#0176d3] text-white"
                              : "rounded-bl-none bg-white border border-[#dddbda] text-[#181818] shadow-xs"
                          }`}
                        >
                          {msg.text}
                        </div>
                        {!isUser && onUseAgentText && msg.id !== `greet-${ticketId}` && (
                          <button
                            type="button"
                            onClick={() => {
                              onUseAgentText(msg.text);
                              setOverlayOpen(false);
                            }}
                            className="mt-1 text-[10px] font-semibold text-[#0176d3] hover:underline"
                          >
                            Use in Service Replies →
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {askingAgent && (
                    <div className="flex items-start animate-message-in">
                      <div className="rounded-xl rounded-bl-none px-3.5 py-2.5 bg-white border border-[#dddbda] text-xs text-[#706e6b]">
                        Checking precedents...
                      </div>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Chat Input */}
                <div className="shrink-0 p-3 border-t border-[#e5e5e5] bg-white flex items-center gap-2">
                  <input
                    type="text"
                    value={agentInput}
                    onChange={(e) => setAgentInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleAskAgent();
                      }
                    }}
                    placeholder="Ask about bugs, playbooks, or version risks..."
                    className="flex-1 min-w-0 rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] placeholder:text-[#706e6b] focus:outline-none focus:border-[#0176d3]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAskAgent()}
                    disabled={!agentInput.trim() || askingAgent || !data}
                    className="px-3 py-2 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40 transition-colors"
                  >
                    <SendIcon className="w-3.5 h-3.5" />
                    <span>Ask</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
