"use client";

import React, { useEffect, useRef, useState } from "react";
import { CaseChannel, ClientSentiment, Scenario } from "@/lib/types";
import {
  MailIcon,
  MessageSquareIcon,
  SendIcon,
  ShieldCheckIcon,
} from "@/components/Icons";
import { DEMO_USE_CASES, getDemoUseCase } from "@/lib/demoUseCases";

type UrgencyOption = "normal" | "high" | "urgent";

const URGENCY_MAP: Record<
  UrgencyOption,
  {
    label: string;
    priority: "P1 - Critical" | "P2 - High" | "P3 - Normal";
    sentiment: ClientSentiment;
  }
> = {
  normal: {
    label: "Normal — General Question",
    priority: "P3 - Normal",
    sentiment: "calm",
  },
  high: {
    label: "High — Service Degraded",
    priority: "P2 - High",
    sentiment: "concerned",
  },
  urgent: {
    label: "Urgent — Production Outage",
    priority: "P1 - Critical",
    sentiment: "escalated_p1",
  },
};

const ACTIVE_CASE_STORAGE_KEY = "support_portal_active_ticket_id";

export default function CustomerSupportPage() {
  const [tickets, setTickets] = useState<Scenario[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);

  // Support request form fields
  const [customerName, setCustomerName] = useState("");
  const [customerRole, setCustomerRole] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [channel, setChannel] = useState<CaseChannel>("chat");
  const [urgency, setUrgency] = useState<UrgencyOption>("high");
  const [environment, setEnvironment] = useState("");
  const [title, setTitle] = useState("");
  const [initialMessage, setInitialMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState("");

  function loadDemoCase(id: string) {
    setTemplateId(id);
    const uc = getDemoUseCase(id);
    if (!uc) return;
    setCustomerName(uc.customerName);
    setCustomerRole(uc.customerRole);
    setChannel(uc.channel);
    setUrgency(uc.urgency);
    setEnvironment(uc.environment.join(", "));
    setTitle(uc.title);
    setInitialMessage(uc.message);
    setFormError(null);
  }

  // Chat composer state
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const restoredSessionRef = useRef(false);

  // Subscribe to SSE stream for instant two-way updates without polling
  useEffect(() => {
    const source = new EventSource("/api/live-cases?stream=1");

    const handleCases = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { cases?: Scenario[] };
        if (!Array.isArray(data.cases)) return;

        const cases = data.cases;
        setTickets(cases);
        if (!restoredSessionRef.current) {
          restoredSessionRef.current = true;
          try {
            const saved = window.sessionStorage.getItem(
              ACTIVE_CASE_STORAGE_KEY
            );
            if (
              saved &&
              cases.some((c) => c.id === saved || c.ticketId === saved)
            ) {
              setActiveCaseId(saved);
            }
          } catch {
            // Ignore storage access errors
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    source.addEventListener("cases", handleCases);
    return () => {
      source.removeEventListener("cases", handleCases);
      source.close();
    };
  }, []);

  const activeTicket =
    tickets.find((c) => c.id === activeCaseId || c.ticketId === activeCaseId) ||
    null;

  useEffect(() => {
    if (activeCaseId) {
      try {
        window.sessionStorage.setItem(ACTIVE_CASE_STORAGE_KEY, activeCaseId);
      } catch {
        // Ignore storage errors
      }
    }
  }, [activeCaseId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeTicket?.initialMessages.length, activeCaseId]);

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !title.trim() || !initialMessage.trim()) {
      setFormError("Please enter your name, a subject, and a brief description.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const constraints = environment
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const mapped = URGENCY_MAP[urgency];

      const res = await fetch("/api/live-cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          customerName: customerName.trim(),
          customerRole: customerRole.trim() || "Customer",
          customerEmail: customerEmail.trim() || undefined,
          channel,
          title: title.trim(),
          description: initialMessage.trim(),
          environmentConstraints: constraints,
          priority: getDemoUseCase(templateId)?.priority ?? mapped.priority,
          clientSentiment: getDemoUseCase(templateId)?.clientSentiment ?? mapped.sentiment,
          templateId: templateId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.case) {
        setFormError(data.error || "Unable to submit your request.");
        return;
      }

      const created = data.case as Scenario;
      setTickets((prev) => [
        created,
        ...prev.filter((c) => c.id !== created.id),
      ]);
      setActiveCaseId(created.id);
      setCreatingNew(false);
      setTitle("");
      setInitialMessage("");
      setTemplateId("");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error submitting request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendMessage() {
    const text = replyText.trim();
    if (!text || !activeTicket || sendingReply) return;

    setSendingReply(true);
    try {
      const res = await fetch("/api/live-cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "message",
          caseId: activeTicket.id,
          sender: "customer",
          name: activeTicket.customerName,
          text,
          ...(activeTicket.channel === "email"
            ? {
                fromEmail: activeTicket.customerEmail,
                toEmail: "support@guardian-service.com",
                subject: activeTicket.emailSubject || activeTicket.title,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.case) {
        const updated = data.case as Scenario;
        setTickets((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        setReplyText("");
      }
    } finally {
      setSendingReply(false);
    }
  }

  const showNewForm = creatingNew || !activeTicket;
  const demoFollowUps = getDemoUseCase(activeTicket?.kbId)?.followUps ?? [];

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#f3f3f3] text-[#181818] flex flex-col">
      {/* Customer Help Center Header */}
      <header className="shrink-0 border-b border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0176d3] text-white flex items-center justify-center shadow-xs">
            <MessageSquareIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-[#181818]">
                Customer Support Center
              </h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#ebf7ee] text-[#2e844a] border border-[#b7e1c2]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2e844a]" />
                Agents Online
              </span>
            </div>
            <p className="text-[11px] text-[#706e6b]">
              Get direct technical assistance from our support engineering team
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCreatingNew(true)}
          className="px-3.5 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-xs font-semibold transition-colors"
        >
          + New Support Request
        </button>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 max-w-6xl w-full mx-auto">
        {/* Left Sidebar: Customer's Open Requests */}
        <aside className="lg:col-span-4 flex flex-col min-h-0 rounded-lg border border-[#dddbda] bg-white overflow-hidden shadow-xs">
          <div className="shrink-0 px-4 py-3 border-b border-[#e5e5e5] bg-[#fafaf9] flex items-center justify-between">
            <span className="text-xs font-bold text-[#181818]">
              My Support Requests ({tickets.length})
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#ecebea]">
            {tickets.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-xs font-semibold text-[#3e3e3c]">
                  No open requests
                </p>
                <p className="text-[11px] text-[#706e6b]">
                  Start a support chat or email inquiry using the form on the
                  right.
                </p>
              </div>
            ) : (
              tickets.map((t) => {
                const isSelected = !showNewForm && activeTicket?.id === t.id;
                const lastMsg = [...t.initialMessages]
                  .reverse()
                  .find((m) => m.sender !== "system");
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveCaseId(t.id);
                      setCreatingNew(false);
                    }}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? "bg-[#eef4ff] border-l-[3px] border-l-[#0176d3]"
                        : "hover:bg-[#f8fafc]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#dddbda] text-[#0176d3] font-semibold">
                        {t.ticketId}
                      </span>
                      <span className="text-[10px] text-[#706e6b]">
                        {lastMsg?.timestamp || "Open"}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#181818] truncate mt-1.5">
                      {t.title}
                    </div>
                    <div className="text-[11px] text-[#706e6b] truncate mt-0.5">
                      {lastMsg ? `${lastMsg.name}: ${lastMsg.text}` : ""}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Panel: Support Intake Form OR Active Chat */}
        <main className="lg:col-span-8 flex flex-col min-h-0 rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white overflow-hidden shadow-xs">
          {showNewForm ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#ecebea] pb-4">
                <div>
                  <h2 className="text-base font-bold text-[#181818]">
                    Contact Technical Support
                  </h2>
                  <p className="text-xs text-[#706e6b] mt-0.5">
                    Share the details of your issue and a support specialist
                    will assist you shortly.
                  </p>
                </div>
                {activeTicket && (
                  <button
                    type="button"
                    onClick={() => setCreatingNew(false)}
                    className="px-2.5 py-1 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] text-xs font-medium text-[#444444]"
                  >
                    Back to {activeTicket.ticketId}
                  </button>
                )}
              </div>

              <div className="rounded-lg border border-[#c9dfff] bg-[#eef4ff] px-3 py-2.5 space-y-1.5">
                <label className="block text-xs font-semibold text-[#014486]">
                  Load a demo case
                </label>
                <select
                  value={templateId}
                  onChange={(e) => loadDemoCase(e.target.value)}
                  className="w-full rounded border border-[#c9dfff] bg-white px-2.5 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                >
                  <option value="">Choose a scenario to fill the form instantly…</option>
                  {DEMO_USE_CASES.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#3e3e3c]">
                  Fills every field below. Edit anything (e.g. add your email to receive the Meet invite), then start the chat.
                </p>
              </div>

              <form onSubmit={handleSubmitRequest} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                      Full Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Jordan Taylor"
                      className="w-full rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                      Company &amp; Role
                    </label>
                    <input
                      type="text"
                      value={customerRole}
                      onChange={(e) => setCustomerRole(e.target.value)}
                      placeholder="e.g. Platform Lead • Acme Corp"
                      className="w-full rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                      Preferred Channel
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setChannel("chat")}
                        className={`py-2 px-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                          channel === "chat"
                            ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                            : "bg-white border-[#dddbda] text-[#444444]"
                        }`}
                      >
                        <MessageSquareIcon className="w-3.5 h-3.5" />
                        Live Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setChannel("email")}
                        className={`py-2 px-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                          channel === "email"
                            ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                            : "bg-white border-[#dddbda] text-[#444444]"
                        }`}
                      >
                        <MailIcon className="w-3.5 h-3.5" />
                        Email Ticket
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                      Urgency
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) =>
                        setUrgency(e.target.value as UrgencyOption)
                      }
                      className="w-full rounded border border-[#dddbda] bg-white px-2.5 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                    >
                      <option value="normal">{URGENCY_MAP.normal.label}</option>
                      <option value="high">{URGENCY_MAP.high.label}</option>
                      <option value="urgent">{URGENCY_MAP.urgent.label}</option>
                    </select>
                  </div>
                </div>

                {(channel === "email" || templateId) && (
                  <div>
                    <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                      Work Email {channel === "chat" && <span className="font-normal text-[#706e6b]">(for the Meet invite)</span>}
                    </label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                    Environment / Product Version
                  </label>
                  <input
                    type="text"
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value)}
                    placeholder="e.g. Cloud Storage bucket (UBLA enabled), gcloud CLI 500.0.0, Cloud Run"
                    className="w-full rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                    Subject <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Briefly summarize your issue..."
                    className="w-full rounded border border-[#dddbda] bg-white px-3 py-2 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#3e3e3c] mb-1">
                    How can we help? <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={initialMessage}
                    onChange={(e) => setInitialMessage(e.target.value)}
                    placeholder="Describe what you're experiencing, any error messages, and recent changes..."
                    className="w-full rounded border border-[#dddbda] bg-white p-3 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3] resize-none"
                  />
                </div>

                {formError && (
                  <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {formError}
                  </div>
                )}

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-xs font-semibold disabled:opacity-50 transition-colors flex items-center gap-1.5"
                  >
                    <SendIcon className="w-3.5 h-3.5" />
                    {submitting
                      ? "Connecting..."
                      : channel === "email"
                      ? "Submit Support Ticket"
                      : "Start Support Chat"}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <>
              {/* Active Support Conversation Header */}
              <div className="shrink-0 px-4 py-3 border-b border-[#e5e5e5] bg-white flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-[#181818]">
                      {activeTicket.title}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] font-semibold">
                      {activeTicket.ticketId}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#ebf7ee] text-[#2e844a] border border-[#b7e1c2]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2e844a]" />
                      Connected
                    </span>
                  </div>
                  <p className="text-[11px] text-[#706e6b] mt-0.5 truncate">
                    {activeTicket.environmentConstraints.join(", ")}
                  </p>
                </div>
              </div>

              {/* Conversation Messages */}
              <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 bg-[#fafaf9]">
                <div className="flex justify-center">
                  <span className="text-[10px] font-medium px-3 py-1 rounded-full bg-white border border-[#dddbda] text-[#706e6b]">
                    Ticket {activeTicket.ticketId} • A support specialist will
                    respond here shortly
                  </span>
                </div>

                {activeTicket.initialMessages.map((msg) => {
                  if (msg.sender === "system") {
                    return (
                      <div key={msg.id} className="flex justify-center">
                        <span className="text-[11px] px-3 py-1 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#014486]">
                          {msg.text}
                        </span>
                      </div>
                    );
                  }

                  const isCustomer = msg.sender === "customer";
                  if (isCustomer) {
                    return (
                      <div key={msg.id} className="flex flex-col items-end">
                        <div className="max-w-[75%] rounded-xl rounded-br-none px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-[#0176d3] text-white shadow-xs">
                          {msg.text}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-[10px] text-[#706e6b]">
                          <span>You</span>
                          <span>• {msg.timestamp}</span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex items-end gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-[#0176d3] text-white flex items-center justify-center shrink-0 mb-4">
                        <ShieldCheckIcon className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col items-start max-w-[75%]">
                        <div className="rounded-xl rounded-bl-none px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-white border border-[#dddbda] text-[#181818] shadow-xs">
                          {msg.text}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-[10px] text-[#706e6b]">
                          <span className="font-semibold text-[#3e3e3c]">
                            {msg.name}
                          </span>
                          <span>• {msg.timestamp}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div ref={chatEndRef} />
              </div>

              {/* Message Composer */}
              <div className="shrink-0 p-3.5 border-t border-[#e5e5e5] bg-white space-y-2">
                {demoFollowUps.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const f = demoFollowUps[Number(e.target.value)];
                      if (f) setReplyText(f.text);
                    }}
                    className="w-full rounded border border-[#c9dfff] bg-[#eef4ff] px-2.5 py-1.5 text-xs text-[#014486] focus:outline-none focus:border-[#0176d3]"
                  >
                    <option value="">Demo follow-up messages…</option>
                    {demoFollowUps.map((f, i) => (
                      <option key={f.label} value={i}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                )}
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Write a message to support..."
                  className="w-full rounded border border-[#dddbda] bg-white p-2.5 text-xs text-[#181818] placeholder:text-[#706e6b] focus:outline-none focus:border-[#0176d3] focus:ring-2 focus:ring-[#0176d3]/20 resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#706e6b]">
                    Enter to send • Shift+Enter for new line
                  </span>
                  <button
                    type="button"
                    onClick={handleSendMessage}
                    disabled={!replyText.trim() || sendingReply}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                  >
                    <SendIcon className="w-3.5 h-3.5" />
                    {sendingReply ? "Sending..." : "Send"}
                  </button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
