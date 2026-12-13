"use client";

import React from "react";
import { ChatMessage, Scenario } from "@/lib/types";
import { CheckCircleIcon, MailIcon, SendIcon } from "@/components/Icons";
import CallApprovalCard from "@/components/CallApprovalCard";

interface EmailCaseViewProps {
  scenario: Scenario;
  messages: ChatMessage[];
  simulatingClient: boolean;
  extractingDetails: boolean;
  contextExpanded: boolean;
  setContextExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  onBack: () => void;
  onAutoExtract: () => void;
  emailTo: string;
  setEmailTo: (val: string) => void;
  emailCc: string;
  setEmailCc: (val: string) => void;
  emailSubject: string;
  setEmailSubject: (val: string) => void;
  composerText: string;
  onComposerChange: (val: string) => void;
  reviewWarning: string | null;
  reviewingSend: boolean;
  insertedReply: boolean;
  onSendEmail: () => void;
  onSendAnyway: () => void;
  endRef: React.RefObject<HTMLDivElement | null>;
}

export function EmailCaseView({
  scenario,
  messages,
  simulatingClient,
  extractingDetails,
  contextExpanded,
  setContextExpanded,
  onBack,
  onAutoExtract,
  emailTo,
  setEmailTo,
  emailCc,
  setEmailCc,
  emailSubject,
  setEmailSubject,
  composerText,
  onComposerChange,
  reviewWarning,
  reviewingSend,
  insertedReply,
  onSendEmail,
  onSendAnyway,
  endRef,
}: EmailCaseViewProps) {
  const isP1 = scenario.priority.startsWith("P1");

  return (
    <section className="lg:col-span-8 flex flex-col h-full min-h-0 rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white overflow-hidden shadow-sm">
      {/* SLDS Email Case Header */}
      <div className="shrink-0 px-4 py-2.5 border-b border-[#e5e5e5] bg-white space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="px-2.5 py-1 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] active:scale-[0.97] text-xs font-medium text-[#0176d3] transition-all shrink-0"
            >
              ← Cases
            </button>

            <div className="w-9 h-9 rounded-lg bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] flex items-center justify-center shrink-0">
              <MailIcon className="w-4 h-4" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-[#181818]">
                  {scenario.customerName}
                </span>
                {scenario.customerEmail && (
                  <span className="text-[11px] text-[#0176d3] font-medium">
                    &lt;{scenario.customerEmail}&gt;
                  </span>
                )}
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#f3f3f3] border border-[#dddbda] text-[#706e6b]">
                  {scenario.ticketId}
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    isP1
                      ? "bg-red-50 text-red-700 border-red-200"
                      : "bg-[#f3f3f3] text-[#444444] border-[#dddbda]"
                  }`}
                >
                  {scenario.priority.split(" ")[0]}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#eef4ff] text-[#014486] border border-[#c9dfff]">
                  Email-to-Case
                </span>
              </div>
              <p className="text-[11px] text-[#706e6b] truncate">
                {scenario.customerRole} • {scenario.emailSubject || scenario.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onAutoExtract}
              disabled={extractingDetails || simulatingClient}
              className="px-2.5 py-1 rounded border border-[#0176d3] bg-[#eef4ff] hover:bg-[#dce9ff] active:scale-[0.97] text-[11px] font-semibold text-[#0176d3] disabled:opacity-50 transition-all"
            >
              {extractingDetails ? "Extracting Details..." : "Auto-Extract Details"}
            </button>
            <button
              onClick={() => setContextExpanded((v) => !v)}
              className="px-2.5 py-1 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] active:scale-[0.97] text-[11px] font-medium text-[#444444] transition-all"
            >
              {contextExpanded ? "Context Details ▲" : "Context Details ▼"}
            </button>
          </div>
        </div>

        {contextExpanded && (
          <div className="pt-2 border-t border-[#ecebea] space-y-2 text-[11px] animate-panel-in">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#706e6b] font-medium">Tools &amp; Logs:</span>
              {scenario.toolLinks.map((tool) => (
                <a
                  key={tool.slug}
                  href={`/tools/${tool.slug}?ticket=${encodeURIComponent(
                    scenario.ticketId
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-0.5 rounded bg-[#eef4ff] hover:bg-[#dce9ff] border border-[#c9dfff] text-[#0176d3] font-semibold text-[10px] transition-colors"
                >
                  {tool.label}
                </a>
              ))}
            </div>
            <div className="text-[#5c4813] text-[11px] bg-[#fef7e0] border border-[#f5d576] rounded px-2.5 py-1.5">
              <strong>Internal Note:</strong> {scenario.internalNotes}
            </div>
          </div>
        )}
      </div>

      {/* SLDS Email Thread Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3 bg-[#fafaf9]">
        <div className="flex justify-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider px-3 py-0.5 rounded-full bg-white border border-[#dddbda] text-[#706e6b]">
            Case Email Thread • {messages.length} Message{messages.length === 1 ? "" : "s"}
          </span>
        </div>

        {messages.map((msg) => {
          if (msg.callProposal) {
            return (
              <div key={msg.id} className="flex justify-center animate-message-in">
                <CallApprovalCard proposal={msg.callProposal} />
              </div>
            );
          }
          if (msg.sender === "system") {
            return (
              <div key={msg.id} className="flex justify-center animate-message-in">
                <span className="text-[11px] px-3 py-1 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#014486]">
                  {msg.text}
                </span>
              </div>
            );
          }

          const isTsr = msg.sender === "tsr";
          return (
            <div
              key={msg.id}
              className={`rounded-lg border bg-white shadow-xs overflow-hidden animate-message-in ${
                isTsr ? "border-[#c9dfff]" : "border-[#dddbda]"
              }`}
            >
              {/* Email Card Header */}
              <div
                className={`px-4 py-2.5 border-b flex flex-wrap items-start justify-between gap-2 ${
                  isTsr
                    ? "bg-[#f4f8ff] border-[#dce9ff]"
                    : "bg-[#f8fafc] border-[#ecebea]"
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                        isTsr
                          ? "bg-[#0176d3] text-white border-[#0176d3]"
                          : "bg-white text-[#444444] border-[#dddbda]"
                      }`}
                    >
                      {isTsr ? "Outbound • Salesforce" : "Inbound Email"}
                    </span>
                    <span className="text-xs font-bold text-[#181818]">
                      {msg.name}
                    </span>
                    {msg.fromEmail && (
                      <span className="text-[11px] text-[#706e6b]">
                        &lt;{msg.fromEmail}&gt;
                      </span>
                    )}
                    {msg.aiTag && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3]">
                        {msg.aiTag}
                      </span>
                    )}
                    {msg.shielded && (
                      <span className="text-[10px] font-semibold text-[#2e844a]">
                        • Verified
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-[#706e6b] flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>
                      <strong>To:</strong>{" "}
                      {msg.toEmail ||
                        (isTsr
                          ? scenario.customerEmail || "customer@enterprise.com"
                          : "support@guardian-service.com")}
                    </span>
                    {msg.cc && (
                      <span>
                        <strong>CC:</strong> {msg.cc}
                      </span>
                    )}
                  </div>

                  {msg.subject && (
                    <div className="text-[11px] text-[#3e3e3c] font-medium">
                      <strong>Subject:</strong> {msg.subject}
                    </div>
                  )}
                </div>

                <span className="text-[11px] text-[#706e6b] shrink-0">
                  {msg.timestamp}
                </span>
              </div>

              {/* Email Body */}
              <div className="px-4 py-3 text-xs text-[#181818] leading-relaxed whitespace-pre-wrap">
                {msg.text}
              </div>
            </div>
          );
        })}

        {simulatingClient && (
          <div className="rounded-lg border border-[#dddbda] bg-white px-4 py-3 flex items-center gap-2 text-xs text-[#706e6b] animate-message-in">
            <span className="w-2 h-2 rounded-full bg-[#0176d3] animate-pulse" />
            <span>{scenario.customerName} is replying by email...</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Salesforce Email Composer */}
      <div className="shrink-0 border-t border-[#dddbda] bg-white p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#706e6b] pb-1 border-b border-[#ecebea]">
          <div className="flex items-center gap-1.5 font-semibold text-[#181818]">
            <MailIcon className="w-3.5 h-3.5 text-[#0176d3]" />
            <span>Salesforce Email Publisher</span>
          </div>
          <span>From: support@guardian-service.com</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex items-center gap-2 rounded border border-[#dddbda] px-2.5 py-1 text-xs bg-[#fafaf9]">
            <span className="text-[11px] font-semibold text-[#706e6b] shrink-0">
              To
            </span>
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-xs text-[#181818] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 rounded border border-[#dddbda] px-2.5 py-1 text-xs bg-[#fafaf9]">
            <span className="text-[11px] font-semibold text-[#706e6b] shrink-0">
              CC
            </span>
            <input
              type="text"
              value={emailCc}
              onChange={(e) => setEmailCc(e.target.value)}
              placeholder="Optional CC..."
              className="flex-1 min-w-0 bg-transparent text-xs text-[#181818] placeholder:text-[#b0adab] focus:outline-none"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 rounded border border-[#dddbda] px-2.5 py-1 text-xs bg-[#fafaf9]">
          <span className="text-[11px] font-semibold text-[#706e6b] shrink-0">
            Subject
          </span>
          <input
            type="text"
            value={emailSubject}
            onChange={(e) => setEmailSubject(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[#181818] focus:outline-none"
          />
        </label>

        {reviewWarning && (
          <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800 flex items-center justify-between gap-2 animate-panel-in">
            <span>{reviewWarning}</span>
            <button
              onClick={onSendAnyway}
              className="shrink-0 px-2.5 py-0.5 rounded bg-white hover:bg-red-100 border border-red-200 text-[10px] font-semibold text-red-800 active:scale-[0.97] transition-all"
            >
              Send Anyway
            </button>
          </div>
        )}

        <textarea
          rows={4}
          value={composerText}
          onChange={(e) => onComposerChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSendEmail();
            }
          }}
          placeholder="Compose your email reply from Salesforce..."
          className="w-full rounded border border-[#dddbda] bg-white p-2.5 text-xs text-[#181818] placeholder:text-[#706e6b] focus:outline-none focus:border-[#0176d3] focus:ring-2 focus:ring-[#0176d3]/20 resize-none transition-all"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-[#706e6b]">
            {reviewingSend ? (
              <span className="text-[#0176d3] font-medium">
                Checking email before sending...
              </span>
            ) : insertedReply ? (
              <span className="text-[#2e844a] font-medium flex items-center gap-1">
                <CheckCircleIcon className="w-3.5 h-3.5" />
                Email draft ready to send
              </span>
            ) : (
              <span>Ctrl+Enter to send email</span>
            )}
          </div>

          <button
            onClick={onSendEmail}
            disabled={!composerText.trim() || !emailTo.trim() || reviewingSend}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] active:scale-[0.97] text-white text-xs font-semibold disabled:opacity-40 transition-all"
          >
            <SendIcon className="w-3.5 h-3.5" />
            {reviewingSend ? "Checking..." : "Send Email"}
          </button>
        </div>
      </div>
    </section>
  );
}
