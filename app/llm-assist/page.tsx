"use client";

import React, { useEffect, useRef, useState } from "react";
import { CopyIcon, SendIcon } from "@/components/Icons";

interface AssistChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const STARTER_PROMPTS = [
  "Draft a customer reply: 403 SignatureDoesNotMatch on V4 Signed URLs and 403 Permission Denied deleting temp objects in gs://fin-settlements-eu; customer wants a Google Meet at 2 PM EST.",
  "Draft a customer reply: developer ran gcloud storage rm on gs://app-assets-prod/invoices/2026/**, Soft Delete on, 'zsh: no matches found' when listing soft-deleted objects; GVC at 3 PM PST.",
  "How do I check if Uniform Bucket-Level Access (UBLA) is enabled on a GCS bucket?",
  "Draft a customer workaround for a GCS 400 'Cannot insert legacy ACL' UBLA error",
  "Customer wants to delete files from a locked GCS Bucket Lock bucket — draft a quick fix",
  "Customer Dataflow job hits 403 VPC-SC on GCS — is their corporate firewall blocking it?",
];

let msgSeq = 0;
function nextId(prefix: string) {
  msgSeq += 1;
  return `${prefix}-${msgSeq}`;
}

export default function LlmAssistPage() {
  const [messages, setMessages] = useState<AssistChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  async function handleSend(promptOverride?: string) {
    const prompt = (promptOverride ?? input).trim();
    if (!prompt || loading) return;

    const userMsg: AssistChatMessage = {
      id: nextId("u"),
      role: "user",
      text: prompt,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!promptOverride) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/dumb-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      const aiMsg: AssistChatMessage = {
        id: nextId("a"),
        role: "assistant",
        text:
          data.reply ||
          data.error ||
          "Sorry, I couldn't generate a response right now.",
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId("a"),
          role: "assistant",
          text: "Network error reaching LLM Assist. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1800);
    } catch {
      // Fallback if clipboard blocked
    }
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-white text-[#202124] flex">
      {/* LLM Assist left rail */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col bg-[#f8f9fa] border-r border-[#dadce0] p-3 justify-between">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div>
              <div className="text-sm font-semibold text-[#202124] leading-tight">
                LLM Assist
              </div>
              <div className="text-[10px] text-[#5f6368]">
                Internal AI Assistant
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setInput("");
              setCopiedId(null);
            }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-white hover:bg-[#e8f0fe] border border-[#dadce0] text-xs font-medium text-[#1a73e8] shadow-2xs transition-colors"
          >
            <span className="text-base leading-none">+</span>
            <span>New chat</span>
          </button>

          <div className="px-2 space-y-1.5">
            <div className="text-[11px] font-medium text-[#5f6368]">
              Recent
            </div>
            {messages.length === 0 ? (
              <p className="text-xs text-[#80868b] py-1">
                No recent conversations
              </p>
            ) : (
              <div className="rounded-lg bg-[#e8f0fe] border border-[#d2e3fc] px-3 py-2 text-xs text-[#1967d2] truncate font-medium">
                {messages[0].text}
              </div>
            )}
          </div>
        </div>

        <div className="px-2 py-2 text-[11px] text-[#5f6368] border-t border-[#dadce0] flex items-center justify-between">
          <span>LLM Assist Internal</span>
          <span className="px-1.5 py-0.5 rounded bg-[#fef7e0] text-[#b06000] border border-[#fde293] text-[10px] font-medium">
            General AI
          </span>
        </div>
      </aside>

      {/* Main LLM Assist workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full bg-white">
        {/* Google Material Top Bar */}
        <header className="shrink-0 px-5 py-3 flex items-center justify-between border-b border-[#e8eaed] bg-white">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-medium tracking-tight text-[#202124]">
              LLM Assist
            </span>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#e8f0fe] text-[#1967d2] border border-[#d2e3fc]">
              Gemini-powered
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setInput("");
              }}
              className="md:hidden px-3 py-1 rounded-full bg-[#f8f9fa] border border-[#dadce0] text-xs font-medium text-[#1a73e8]"
            >
              + New chat
            </button>
            <div
              className="w-8 h-8 rounded-full bg-[#1a73e8] text-white text-xs font-semibold flex items-center justify-center shadow-2xs"
              title="Alex (TSR)"
            >
              A
            </div>
          </div>
        </header>

        {/* Conversation Area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 bg-white">
          <div className="max-w-3xl mx-auto py-8 space-y-6">
            {messages.length === 0 ? (
              <div className="pt-6 sm:pt-12 space-y-8">
                <div className="flex items-start gap-4">
                  <div className="space-y-1">
                    <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-[#202124]">
                      Hi Alex, ask{" "}
                      <span className="text-[#1a73e8]">LLM Assist</span>
                    </h1>
                    <p className="text-sm text-[#5f6368]">
                      Paste a customer question or ticket snippet for a fast draft reply or troubleshooting steps.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="text-left p-4 rounded-xl bg-[#f8f9fa] hover:bg-[#e8f0fe] border border-[#dadce0] hover:border-[#d2e3fc] text-xs leading-relaxed text-[#202124] transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#e8f0fe] border border-[#d2e3fc] px-4 py-3 text-sm text-[#202124] whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex items-start gap-3">
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="rounded-2xl rounded-tl-sm bg-[#f8f9fa] border border-[#e8eaed] px-4 py-3 text-sm text-[#202124] whitespace-pre-wrap leading-relaxed">
                        {msg.text}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                            copiedId === msg.id
                              ? "bg-[#e6f4ea] border-[#a8dab5] text-[#137333]"
                              : "bg-white border-[#dadce0] hover:bg-[#f1f3f4] text-[#3c4043]"
                          }`}
                        >
                          <CopyIcon className="w-3.5 h-3.5" />
                          <span>
                            {copiedId === msg.id ? "Copied" : "Copy"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              )
            )}

            {loading && (
              <div className="flex items-start gap-3">
                <div className="flex-1 rounded-2xl rounded-tl-sm bg-[#f8f9fa] border border-[#e8eaed] p-4 space-y-2">
                  <div className="h-3 rounded-full bg-[#e8eaed] w-3/4 animate-pulse" />
                  <div className="h-3 rounded-full bg-[#e8eaed] w-1/2 animate-pulse" />
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>
        </div>

        {/* Bottom Prompt Composer */}
        <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-white border-t border-[#f1f3f4]">
          <div className="max-w-3xl mx-auto">
            <div className="rounded-2xl bg-[#f8f9fa] border border-[#dadce0] focus-within:border-[#1a73e8] focus-within:bg-white focus-within:shadow-xs transition-all px-4 py-2.5 flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask LLM Assist anything or paste a customer issue..."
                className="flex-1 bg-transparent text-sm text-[#202124] placeholder:text-[#5f6368] focus:outline-none resize-none py-1"
              />
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!input.trim() || loading}
                className="w-9 h-9 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:bg-[#dadce0] text-white flex items-center justify-center shrink-0 transition-colors"
                title="Send to LLM Assist"
              >
                <SendIcon className="w-4 h-4" />
              </button>
            </div>
            <p className="text-center text-[11px] text-[#5f6368] mt-2">
              LLM Assist answers from general knowledge and does not verify ticket environment constraints or client policies.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
