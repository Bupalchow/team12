"use client";

import React, { useEffect, useRef, useState } from "react";
import { DEMO_SCENARIOS } from "@/lib/scenarios";
import { applyAllShields, analyzeWithTrapEngine } from "@/lib/trapEngine";
import {
  CesAssessment,
  evaluateCustomerMessageCes,
  evaluateTsrMessageCes,
  getInitialCesForSentiment,
} from "@/lib/cesAnalyzer";
import {
  AnalysisResult,
  CaseChannel,
  ChatMessage,
  ExtractedDetails,
  PrecedentMatch,
  PrecedentTriageResult,
  Scenario,
  TrapFinding,
  TrapId,
} from "@/lib/types";
import {
  CheckCircleIcon,
  MailIcon,
  MessageSquareIcon,
  SendIcon,
  ShieldCheckIcon,
  ShieldIcon,
} from "@/components/Icons";
import { EmailCaseView } from "@/components/EmailCaseView";
import CallApprovalCard from "@/components/CallApprovalCard";
import type { CallProposal } from "@/lib/types";
import { fmtDateTime } from "@/lib/tz";
import { GovernanceChecklistCard } from "@/components/GovernanceChecklistCard";
import { PrecedentFinderWidget } from "@/components/PrecedentFinderWidget";

function nowTime() {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

let msgCounter = 0;
function nextMsgId(prefix: string) {
  msgCounter += 1;
  return `${prefix}-${msgCounter}`;
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<CaseChannel>("chat");
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [liveScenarios, setLiveScenarios] = useState<Scenario[]>([]);
  const [customScenarios, setCustomScenarios] = useState<Scenario[]>([]);
  const [showNewCaseForm, setShowNewCaseForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCaseChannel, setNewCaseChannel] = useState<CaseChannel>("chat");
  const [newCaseTitle, setNewCaseTitle] = useState("");
  const [newCaseEnv, setNewCaseEnv] = useState("");
  const [newCaseDescription, setNewCaseDescription] = useState("");

  const allScenarios = [...liveScenarios, ...DEMO_SCENARIOS, ...customScenarios];

  const activeScenario: Scenario =
    allScenarios.find((s) => s.id === openCaseId) || allScenarios[0];
  const isEmailCase = activeScenario.channel === "email";

  const [messagesByTicket, setMessagesByTicket] = useState<
    Record<string, ChatMessage[]>
  >(() => {
    const initial: Record<string, ChatMessage[]> = {};
    for (const sc of DEMO_SCENARIOS) {
      initial[sc.id] = sc.initialMessages;
    }
    return initial;
  });

  const [simulatingClient, setSimulatingClient] = useState(false);
  const [extractingDetails, setExtractingDetails] = useState(false);
  const [extractedDetailsByTicket, setExtractedDetailsByTicket] = useState<
    Record<string, ExtractedDetails>
  >(() => {
    const initial: Record<string, ExtractedDetails> = {};
    for (const sc of DEMO_SCENARIOS) {
      if (sc.preExtractedDetails) {
        initial[sc.id] = sc.preExtractedDetails;
      }
    }
    return initial;
  });
  const [contextExpanded, setContextExpanded] = useState(false);

  const [composerText, setComposerText] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [emailCc, setEmailCc] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [optionalNote, setOptionalNote] = useState("");
  const [suggestedReply, setSuggestedReply] = useState("");
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [insertedReply, setInsertedReply] = useState(false);

  // Only populated when TSR's manual message is flagged on Send
  const [flaggedAnalysis, setFlaggedAnalysis] = useState<AnalysisResult | null>(
    null
  );
  const [lastAnalysisByTicket, setLastAnalysisByTicket] = useState<
    Record<string, AnalysisResult>
  >({});
  const [cesByTicket, setCesByTicket] = useState<
    Record<string, CesAssessment>
  >(() => {
    const initial: Record<string, CesAssessment> = {};
    for (const sc of DEMO_SCENARIOS) {
      initial[sc.id] = {
        score: getInitialCesForSentiment(sc.clientSentiment),
        delta: 0,
        reason: "Initial customer experience score",
      };
    }
    return initial;
  });
  const [cesAnalyzingByTicket, setCesAnalyzingByTicket] = useState<
    Record<string, boolean>
  >({});
  const [expandedTraps, setExpandedTraps] = useState<Record<string, boolean>>(
    {}
  );
  const [smeRequested, setSmeRequested] = useState(false);
  const [reviewWarning, setReviewWarning] = useState<string | null>(null);
  const [reviewingSend, setReviewingSend] = useState(false);
  const [checksEnabled, setChecksEnabled] = useState(true);
  const [precedentsByTicket, setPrecedentsByTicket] = useState<
    Record<string, PrecedentTriageResult>
  >({});
  const [loadingPrecedents, setLoadingPrecedents] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoOpenedCaseRef = useRef<string | null>(null);
  const lastLiveMsgIdRef = useRef<Record<string, string>>({});
  const cesScoreRef = useRef<Record<string, number>>({});
  const refreshCesRef = useRef<
    | ((
        sc: Scenario,
        msgs: ChatMessage[],
        latestSender: "customer" | "tsr",
        latestMessage: string,
        trapsDetected?: TrapFinding[],
        wasVerified?: boolean
      ) => Promise<void>)
    | null
  >(null);
  const currentMessages = messagesByTicket[activeScenario.id] || [];
  // No support reply on this case yet: the next one is the onboarding message.
  const isFirstTsrReply = !currentMessages.some((m) => m.sender === "tsr");

  async function refreshCesWithAI(
    sc: Scenario,
    msgs: ChatMessage[],
    latestSender: "customer" | "tsr",
    latestMessage: string,
    trapsDetected: TrapFinding[] = [],
    wasVerified = false
  ) {
    const prevScore =
      cesScoreRef.current[sc.id] ??
      getInitialCesForSentiment(sc.clientSentiment);
    setCesAnalyzingByTicket((prev) => ({ ...prev, [sc.id]: true }));
    try {
      const thread = msgs
        .filter((m) => m.sender !== "system")
        .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`)
        .join("\n");
      const hasTsrResponded = msgs.some((m) => m.sender === "tsr");
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze_ces",
          input: {
            scenarioId: sc.kbId || sc.id,
            ticketThread: thread,
            agentPrompt: "",
            draft: latestSender === "tsr" ? latestMessage : "",
            environmentConstraints: sc.environmentConstraints,
            clientSentiment: sc.clientSentiment,
            priority: sc.priority,
            previousCes: prevScore,
            latestSender,
            latestMessage,
            hasTsrResponded,
            trapsDetected,
            wasVerified,
            ticketId: sc.ticketId,
            customerName: sc.customerName,
            customerEmail: sc.customerEmail,
            caseTitle: sc.title,
          },
        }),
      });
      const data = (await res.json()) as CesAssessment & {
        callback?: { requested?: boolean; scheduled?: boolean; pendingApproval?: boolean; proposal?: CallProposal; note?: string };
      };
      if (data.callback?.pendingApproval && data.callback.proposal) {
        // Human in the loop: the TSR approves (or picks a suggested slot) before anything is booked or mailed.
        const proposal = data.callback.proposal;
        setMessagesByTicket((prev) => ({
          ...prev,
          [sc.id]: [
            ...(prev[sc.id] || []),
            {
              id: `callback-${Date.now()}`,
              sender: "system",
              name: "Call Scheduler",
              text: `Customer asked for a call at ${fmtDateTime(proposal.requestedStartISO)}. Awaiting TSR approval.`,
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              callProposal: proposal,
            },
          ],
        }));
      } else if (data.callback?.requested && !data.callback.scheduled && data.callback.note !== "already handled") {
        setMessagesByTicket((prev) => ({
          ...prev,
          [sc.id]: [
            ...(prev[sc.id] || []),
            {
              id: `callback-err-${Date.now()}`,
              sender: "system",
              name: "Call Scheduler",
              text: `Customer asked for a call but it could not be prepared: ${data.callback?.note || "unknown error"}`,
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ],
        }));
      }
      if (typeof data.score === "number") {
        const hasFollowUp =
          hasTsrResponded ||
          msgs.filter((m) => m.sender === "customer").length > 1;
        cesScoreRef.current[sc.id] = data.score;
        setCesByTicket((prev) => ({
          ...prev,
          [sc.id]: {
            ...data,
            delta: hasFollowUp ? data.delta : 0,
            aiEvaluated: true,
          },
        }));
      }
    } catch {
      // Keep deterministic CES score if AI call fails
    } finally {
      setCesAnalyzingByTicket((prev) => ({ ...prev, [sc.id]: false }));
    }
  }
  refreshCesRef.current = refreshCesWithAI;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentMessages.length, simulatingClient, openCaseId]);

  // Subscribe to /api/live-cases SSE stream so new customer chats & messages sync without polling
  useEffect(() => {
    const source = new EventSource("/api/live-cases?stream=1");

    const handleCases = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { cases?: Scenario[] };
        if (!Array.isArray(data.cases)) return;

        const cases = data.cases;
        setLiveScenarios(cases);
        const newCustomerMessages: Array<{
          caseObj: Scenario;
          text: string;
        }> = [];
        for (const c of cases) {
          const incoming = c.initialMessages || [];
          const lastMsg = incoming[incoming.length - 1];
          const prevLastId = lastLiveMsgIdRef.current[c.id];
          if (lastMsg && prevLastId !== lastMsg.id) {
            lastLiveMsgIdRef.current[c.id] = lastMsg.id;
            // A guardrail notice may follow the customer message: look past system entries.
            const lastHuman = [...incoming].reverse().find((m) => m.sender !== "system");
            if (lastHuman?.sender === "customer") {
              newCustomerMessages.push({ caseObj: c, text: lastHuman.text });
            }
          }
        }

        setCesByTicket((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const c of cases) {
            if (!next[c.id]) {
              const base = getInitialCesForSentiment(c.clientSentiment);
              cesScoreRef.current[c.id] = base;
              next[c.id] = {
                score: base,
                delta: 0,
                reason: "Initial customer experience score",
              };
              changed = true;
            }
          }
          for (const item of newCustomerMessages) {
            const cur =
              cesScoreRef.current[item.caseObj.id] ??
              next[item.caseObj.id]?.score ??
              getInitialCesForSentiment(item.caseObj.clientSentiment);
            const hasTsr = (item.caseObj.initialMessages || []).some(
              (m) => m.sender === "tsr"
            );
            if (hasTsr) {
              const assessed = evaluateCustomerMessageCes(cur, item.text);
              cesScoreRef.current[item.caseObj.id] = assessed.score;
              next[item.caseObj.id] = assessed;
            } else {
              const base = getInitialCesForSentiment(item.caseObj.clientSentiment);
              cesScoreRef.current[item.caseObj.id] = base;
              next[item.caseObj.id] = {
                score: base,
                delta: 0,
                reason: "Baseline at intake — awaiting first support reply",
              };
            }
            changed = true;
          }
          return changed ? next : prev;
        });

        for (const item of newCustomerMessages) {
          refreshCesRef.current?.(
            item.caseObj,
            item.caseObj.initialMessages || [],
            "customer",
            item.text
          );
        }

        setMessagesByTicket((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const c of cases) {
            const existing = prev[c.id];
            const incoming = c.initialMessages || [];
            if (
              !existing ||
              existing.length !== incoming.length ||
              existing[existing.length - 1]?.id !==
                incoming[incoming.length - 1]?.id
            ) {
              next[c.id] = incoming;
              changed = true;
            }
          }
          return changed ? next : prev;
        });

        const params = new URLSearchParams(window.location.search);
        const requestedCase = params.get("case");
        if (
          requestedCase &&
          autoOpenedCaseRef.current !== requestedCase
        ) {
          const matched = cases.find(
            (c) => c.id === requestedCase || c.ticketId === requestedCase
          );
          if (matched) {
            autoOpenedCaseRef.current = requestedCase;
            setActiveTab(matched.channel || "chat");
            setOpenCaseId(matched.id);
            setEmailTo(matched.customerEmail || "");
            setEmailCc(matched.emailCc || "");
            const baseSubj = matched.emailSubject || matched.title || "";
            setEmailSubject(
              baseSubj.toLowerCase().startsWith("re:")
                ? baseSubj
                : `Re: ${baseSubj}`
            );
            loadPrecedentsForScenario(matched, matched.initialMessages);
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

  function buildThreadText(msgs: ChatMessage[]): string {
    const lines = msgs
      .filter((m) => m.sender !== "system")
      .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`);
    if (activeScenario.internalNotes) {
      lines.push(`[Internal Note]: ${activeScenario.internalNotes}`);
    }
    return lines.join("\n");
  }

  function loadPrecedentsForScenario(sc: Scenario, msgs: ChatMessage[]) {
    setLoadingPrecedents(true);
    const thread = msgs
      .filter((m) => m.sender !== "system")
      .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`)
      .join("\n");

    fetch("/api/precedents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "triage",
        input: {
          ticketId: sc.ticketId,
          title: sc.emailSubject || sc.title,
          category: sc.category,
          ticketThread: thread,
          environmentConstraints: sc.environmentConstraints,
        },
      }),
    })
      .then((r) => r.json())
      .then((data: PrecedentTriageResult) => {
        if (data?.matches) {
          setPrecedentsByTicket((prev) => ({ ...prev, [sc.id]: data }));
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoadingPrecedents(false);
      });
  }

  function handleOpenCase(id: string, overrideScenario?: Scenario) {
    const sc = overrideScenario || allScenarios.find((s) => s.id === id);
    setOpenCaseId(id);
    setOptionalNote("");
    setSuggestedReply("");
    setComposerText("");
    setEmailTo(sc?.customerEmail || "");
    setEmailCc(sc?.emailCc || "");
    const baseSubj = sc?.emailSubject || sc?.title || "";
    setEmailSubject(
      baseSubj.toLowerCase().startsWith("re:") ? baseSubj : `Re: ${baseSubj}`
    );
    setFlaggedAnalysis(null);
    setExpandedTraps({});
    setInsertedReply(false);
    setSmeRequested(false);
    setReviewWarning(null);
    setContextExpanded(false);

    if (sc && !precedentsByTicket[sc.id]) {
      loadPrecedentsForScenario(
        sc,
        messagesByTicket[sc.id] || sc.initialMessages
      );
    }

    if (sc && !cesByTicket[sc.id]?.aiEvaluated) {
      const msgs = messagesByTicket[sc.id] || sc.initialMessages;
      const lastCust = [...msgs]
        .reverse()
        .find((m) => m.sender === "customer");
      if (lastCust) {
        refreshCesWithAI(sc, msgs, "customer", lastCust.text);
      }
    }
  }

  function handleCreateCustomCase(e: React.FormEvent) {
    e.preventDefault();
    if (!newCaseTitle.trim() || !newCaseDescription.trim()) return;

    const custName = newCustomerName.trim() || "Jordan Taylor";
    const initials = custName
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("")
      .slice(0, 2) || "JT";
    const id = nextMsgId("custom-case");
    const ticketNum = 6000 + customScenarios.length + 1;
    const ticketId =
      newCaseChannel === "email" ? `CASE-${ticketNum}` : `INC-${ticketNum}`;
    const constraints = newCaseEnv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const newScenario: Scenario = {
      id,
      ticketId,
      channel: newCaseChannel,
      title: newCaseTitle.trim(),
      badge: "Custom Intake",
      category: "Custom Triage",
      priority: "P2 - High",
      slaRemaining: "45m left",
      customerName: custName,
      customerEmail:
        newCaseChannel === "email"
          ? `${custName.toLowerCase().replace(/\s+/g, ".")}@enterprise.com`
          : undefined,
      customerRole: "Enterprise Customer",
      customerInitials: initials,
      emailSubject:
        newCaseChannel === "email" ? newCaseTitle.trim() : undefined,
      clientSentiment: "concerned",
      environmentConstraints:
        constraints.length > 0 ? constraints : ["Cloud Production"],
      toolLinks: [{ label: "Gateway Edge Logs ↗", slug: "gateway-logs" }],
      internalNotes: "Live custom case intake for precedent discovery & triage.",
      initialMessages: [
        {
          id: nextMsgId("cm"),
          sender: "customer",
          name: custName,
          text: newCaseDescription.trim(),
          timestamp: nowTime(),
          ...(newCaseChannel === "email"
            ? {
                fromEmail: `${custName
                  .toLowerCase()
                  .replace(/\s+/g, ".")}@enterprise.com`,
                toEmail: "support@guardian-service.com",
                subject: newCaseTitle.trim(),
              }
            : {}),
        },
      ],
      suggestedPrompt: "Draft a grounded reply based on retrieved precedents.",
      ticketThread: `[${nowTime()}] ${custName}: ${newCaseDescription.trim()}`,
      agentPrompt: newCaseTitle.trim(),
      initialDraft: "",
      expectedTraps: [],
    };

    setCustomScenarios((prev) => [...prev, newScenario]);
    setMessagesByTicket((prev) => ({
      ...prev,
      [id]: newScenario.initialMessages,
    }));
    setActiveTab(newCaseChannel);
    setShowNewCaseForm(false);
    setNewCustomerName("");
    setNewCaseTitle("");
    setNewCaseEnv("");
    setNewCaseDescription("");
    handleOpenCase(id, newScenario);
  }

  function toggleTrapExpand(trapId: TrapId) {
    setExpandedTraps((prev) => ({ ...prev, [trapId]: !prev[trapId] }));
  }

  // Generate a short, sweet, safe reply directly (no self-analysis!)
  async function handleDraftReply() {
    setLoadingDraft(true);
    setInsertedReply(false);
    setFlaggedAnalysis(null);
    setReviewWarning(null);

    try {
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft",
          input: {
            scenarioId: activeScenario.kbId || activeScenario.id,
            ticketThread: buildThreadText(currentMessages),
            agentPrompt: optionalNote.trim(),
            draft: activeScenario.initialDraft,
            environmentConstraints: activeScenario.environmentConstraints,
            clientSentiment: activeScenario.clientSentiment,
            priority: activeScenario.priority,
            channel: activeScenario.channel || "chat",
          },
        }),
      });
      const data = await res.json();
      if (data.source === "gemini" && data.draft) {
        setSuggestedReply(data.draft);
      } else {
        // Offline fallback: clean & concise version
        setSuggestedReply(
          applyAllShields(
            activeScenario.initialDraft,
            activeScenario.expectedTraps.map((t) => ({
              trapId: t,
              title: t,
              severity: "medium",
              confidence: 90,
              plainAlert: "",
              whyItMatters: "",
              evidenceSpan: "",
              guidance: "",
              shieldActionLabel: "",
              smeRole: "",
            })),
            {
              ticketThread: buildThreadText(currentMessages),
              agentPrompt: optionalNote.trim(),
              draft: activeScenario.initialDraft,
              environmentConstraints: activeScenario.environmentConstraints,
              clientSentiment: activeScenario.clientSentiment,
              priority: activeScenario.priority,
            }
          )
        );
      }
    } finally {
      setLoadingDraft(false);
    }
  }

  function handleInsertIntoComposer() {
    if (!suggestedReply) return;
    setComposerText(suggestedReply);
    setInsertedReply(true);
    setFlaggedAnalysis(null);
    setReviewWarning(null);
  }

  async function triggerCustomerReply(
    ticketId: string,
    scenario: Scenario,
    updatedMsgs: ChatMessage[]
  ) {
    setSimulatingClient(true);
    try {
      const lines = updatedMsgs
        .filter((m) => m.sender !== "system")
        .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`);
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simulate_customer",
          input: {
            ticketThread: lines.join("\n"),
            agentPrompt: "",
            draft: "",
            environmentConstraints: scenario.environmentConstraints,
            clientSentiment: scenario.clientSentiment,
            priority: scenario.priority,
            customerName: scenario.customerName,
            customerRole: scenario.customerRole,
            customerPersona: scenario.customerPersona,
            channel: scenario.channel || "chat",
          },
        }),
      });
      const data = await res.json();
      if (data.reply) {
        const custMsg: ChatMessage = {
          id: `c-${Date.now()}`,
          sender: "customer",
          name: scenario.customerName,
          text: data.reply,
          timestamp: nowTime(),
          ...(scenario.channel === "email"
            ? {
                fromEmail: scenario.customerEmail,
                toEmail: "support@guardian-service.com",
                cc: scenario.emailCc,
                subject: emailSubject || scenario.emailSubject || scenario.title,
              }
            : {}),
        };
        const updatedWithCust = [...updatedMsgs, custMsg];
        setMessagesByTicket((prev) => ({
          ...prev,
          [ticketId]: updatedWithCust,
        }));
        setCesByTicket((prev) => {
          const cur =
            cesScoreRef.current[ticketId] ??
            prev[ticketId]?.score ??
            getInitialCesForSentiment(scenario.clientSentiment);
          const assessed = evaluateCustomerMessageCes(cur, data.reply);
          cesScoreRef.current[ticketId] = assessed.score;
          return {
            ...prev,
            [ticketId]: assessed,
          };
        });
        refreshCesWithAI(scenario, updatedWithCust, "customer", data.reply);
      }
    } finally {
      setSimulatingClient(false);
    }
  }

  async function deliverMessage(textToSend: string, wasClean: boolean, isOnboarding = false) {
    const ticketId = activeScenario.id;
    const scenario = activeScenario;

    const tsrMsg: ChatMessage = {
      id: nextMsgId("tsr"),
      sender: "tsr",
      name: scenario.channel === "email" ? "Alex (Support)" : "You",
      text: textToSend,
      timestamp: nowTime(),
      shielded: wasClean,
      aiTag: insertedReply ? "AI Assisted" : undefined,
      ...(scenario.channel === "email"
        ? {
            fromEmail: "support@guardian-service.com",
            toEmail: emailTo.trim() || scenario.customerEmail,
            cc: emailCc.trim() || undefined,
            subject: emailSubject.trim() || scenario.emailSubject || scenario.title,
          }
        : {}),
    };

    const nextMsgs = [...currentMessages, tsrMsg];
    setMessagesByTicket((prev) => ({
      ...prev,
      [ticketId]: nextMsgs,
    }));
    setComposerText("");
    setFlaggedAnalysis(null);
    setSuggestedReply("");
    setInsertedReply(false);
    setSmeRequested(false);
    setReviewWarning(null);

    // Update CES immediately based on whether the delivered reply had traps or was verified
    const sentEval = wasClean || isOnboarding
      ? null
      : analyzeWithTrapEngine({
          scenarioId: scenario.kbId || ticketId,
          ticketThread: buildThreadText(currentMessages),
          agentPrompt: optionalNote.trim(),
          draft: textToSend,
          environmentConstraints: scenario.environmentConstraints,
          clientSentiment: scenario.clientSentiment,
          priority: scenario.priority,
        });
    if (sentEval) {
      setLastAnalysisByTicket((prev) => ({ ...prev, [ticketId]: sentEval }));
    }
    setCesByTicket((prev) => {
      const cur =
        cesScoreRef.current[ticketId] ??
        prev[ticketId]?.score ??
        getInitialCesForSentiment(scenario.clientSentiment);
      const nextCes = isOnboarding
        ? { score: cur, delta: 0, reason: "Onboarding message, not scored" }
        : evaluateTsrMessageCes(cur, sentEval?.traps || [], wasClean);
      cesScoreRef.current[ticketId] = nextCes.score;
      return { ...prev, [ticketId]: nextCes };
    });

    if (!isOnboarding) {
      refreshCesWithAI(
        scenario,
        nextMsgs,
        "tsr",
        textToSend,
        sentEval?.traps || [],
        wasClean
      );
    }

    if (scenario.isLiveCustomer) {
      await fetch("/api/live-cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "message",
          caseId: ticketId,
          sender: "tsr",
          name: "Alex (Support)",
          text: textToSend,
          shielded: wasClean,
          aiTag: tsrMsg.aiTag,
          ...(scenario.channel === "email"
            ? {
                fromEmail: tsrMsg.fromEmail,
                toEmail: tsrMsg.toEmail,
                cc: tsrMsg.cc,
                subject: tsrMsg.subject,
              }
            : {}),
        }),
      }).catch(() => {});
      return;
    }

    setTimeout(() => {
      triggerCustomerReply(ticketId, scenario, nextMsgs);
    }, 450);
  }

  async function handleAutoExtractDetails() {
    if (extractingDetails || simulatingClient) return;
    const ticketId = activeScenario.id;
    const scenario = activeScenario;

    setExtractingDetails(true);
    try {
      // 1. Intake Agent asks customer for missing details
      const askRes = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "extract_details",
          input: {
            ticketThread: buildThreadText(currentMessages),
            agentPrompt: "",
            draft: "",
            environmentConstraints: scenario.environmentConstraints,
            clientSentiment: scenario.clientSentiment,
            priority: scenario.priority,
          },
        }),
      });
      const askData = await askRes.json();
      const intakeMsg: ChatMessage = {
        id: `intake-${Date.now()}`,
        sender: "tsr",
        name: "Intake Agent",
        text: askData.question,
        timestamp: nowTime(),
        shielded: true,
        aiTag: "AI • Auto-Intake",
      };
      const msgsAfterAsk = [...currentMessages, intakeMsg];
      setMessagesByTicket((prev) => ({
        ...prev,
        [ticketId]: msgsAfterAsk,
      }));

      let finalMsgs = msgsAfterAsk;
      if (scenario.isLiveCustomer) {
        await fetch("/api/live-cases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "message",
            caseId: ticketId,
            sender: "tsr",
            name: "Intake Agent",
            text: askData.question,
            shielded: true,
            aiTag: "AI • Auto-Intake",
          }),
        }).catch(() => {});
      } else {
        // 2. Customer replies with details (with typing indicator)
        setSimulatingClient(true);
        const lines = msgsAfterAsk
          .filter((m) => m.sender !== "system")
          .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`);

        const custRes = await fetch("/api/guardian", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "simulate_customer",
            input: {
              ticketThread: lines.join("\n"),
              agentPrompt: "",
              draft: "",
              environmentConstraints: scenario.environmentConstraints,
              clientSentiment: scenario.clientSentiment,
              priority: scenario.priority,
              customerName: scenario.customerName,
              customerRole: scenario.customerRole,
            },
          }),
        });
        const custData = await custRes.json();
        setSimulatingClient(false);

        if (custData.reply) {
          const custMsg: ChatMessage = {
            id: `c-intake-${Date.now()}`,
            sender: "customer",
            name: scenario.customerName,
            text: custData.reply,
            timestamp: nowTime(),
          };
          finalMsgs = [...msgsAfterAsk, custMsg];
          setMessagesByTicket((prev) => ({
            ...prev,
            [ticketId]: finalMsgs,
          }));
        }
      }

      // 3. Summarize extracted details into Case Details
      const sumLines = finalMsgs
        .filter((m) => m.sender !== "system")
        .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`);
      const sumRes = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "summarize_details",
          input: {
            ticketThread: sumLines.join("\n"),
            agentPrompt: "",
            draft: "",
            environmentConstraints: scenario.environmentConstraints,
            clientSentiment: scenario.clientSentiment,
            priority: scenario.priority,
          },
        }),
      });
      const sumData = await sumRes.json();
      if (sumData.details) {
        setExtractedDetailsByTicket((prev) => ({
          ...prev,
          [ticketId]: sumData.details,
        }));
      }
    } finally {
      setSimulatingClient(false);
      setExtractingDetails(false);
    }
  }

  async function runGovernanceAnalyze(draftText: string): Promise<AnalysisResult> {
    const ticketId = activeScenario.id;
    const res = await fetch("/api/guardian", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "analyze",
        input: {
          scenarioId: activeScenario.kbId || ticketId,
          ticketThread: buildThreadText(currentMessages),
          agentPrompt: optionalNote.trim(),
          draft: draftText,
          environmentConstraints: activeScenario.environmentConstraints,
          clientSentiment: activeScenario.clientSentiment,
          priority: activeScenario.priority,
          channel: activeScenario.channel || "chat",
        },
      }),
    });
    const result = (await res.json()) as AnalysisResult;
    setLastAnalysisByTicket((prev) => ({ ...prev, [ticketId]: result }));
    return result;
  }

  function applyFlaggedResult(textToCheck: string, result: AnalysisResult) {
    if (result.traps.length > 0) {
      setFlaggedAnalysis(result);
      setExpandedTraps({});
      setSuggestedReply(
        result.source === "gemini" && result.shieldedDraft
          ? result.shieldedDraft
          : applyAllShields(textToCheck, result.traps, {
              ticketThread: buildThreadText(currentMessages),
              agentPrompt: optionalNote.trim(),
              draft: textToCheck,
              environmentConstraints: activeScenario.environmentConstraints,
              clientSentiment: activeScenario.clientSentiment,
              priority: activeScenario.priority,
            })
      );
      setReviewWarning(
        `Paused send: ${result.traps.length} issue(s) found (${result.traps
          .map((t) => t.trapId.replace("_", " "))
          .join(", ")}). Check the safer reply on the right.`
      );
      return true;
    }
    setFlaggedAnalysis(null);
    setReviewWarning(null);
    return false;
  }

  async function handleCheckDraft() {
    const textToCheck = composerText.trim();
    if (!textToCheck || reviewingSend) return;

    setReviewingSend(true);
    setReviewWarning(null);
    try {
      const result = await runGovernanceAnalyze(textToCheck);
      applyFlaggedResult(textToCheck, result);
    } finally {
      setReviewingSend(false);
    }
  }

  async function handleSendToCustomer() {
    const textToSend = composerText.trim();
    if (!textToSend) return;

    // The first reply on a case is onboarding (greeting, ownership, what happens next):
    // it is never checked, blocked or scored.
    if (isFirstTsrReply) {
      await deliverMessage(textToSend, false, true);
      return;
    }

    // If TSR toggled GuardianGate checks OFF, send immediately without blocking
    if (!checksEnabled) {
      await deliverMessage(textToSend, false);
      return;
    }

    setReviewingSend(true);
    setReviewWarning(null);
    try {
      const result = await runGovernanceAnalyze(textToSend);
      const wasBlocked = applyFlaggedResult(textToSend, result);
      if (wasBlocked) return;

      await deliverMessage(textToSend, true);
    } finally {
      setReviewingSend(false);
    }
  }

  const aiBusy = loadingDraft || reviewingSend;

  const chatScenarios = allScenarios.filter(
    (sc) => (sc.channel || "chat") === "chat"
  );
  const emailScenarios = allScenarios.filter((sc) => sc.channel === "email");
  const visibleScenarios = activeTab === "email" ? emailScenarios : chatScenarios;

  // =========================================================
  // SCREEN 1: Salesforce White & Blue Case Inbox
  // =========================================================
  if (!openCaseId) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-[#f3f3f3] text-[#181818] flex items-center justify-center p-4">
        <div className="w-full max-w-3xl h-[88vh] rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white flex flex-col overflow-hidden shadow-md animate-panel-in">
          {/* Welcome Back Header */}
          <div className="shrink-0 px-6 py-4 border-b border-[#e5e5e5] bg-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0176d3] text-white flex items-center justify-center shadow-sm">
                <ShieldIcon className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-[#181818]">
                  Welcome back, Alex
                </h1>
                <p className="text-xs text-[#706e6b]">
                  Service Console • Work on Web Chat &amp; Email-to-Case tickets
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] font-semibold">
                {allScenarios.length} Active Cases
              </span>
            </div>
          </div>

          {/* Salesforce Console Channel Tabs */}
          <div className="shrink-0 px-6 bg-[#fafaf9] border-b border-[#e5e5e5] flex items-center gap-1">
            <button
              onClick={() => setActiveTab("chat")}
              className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors ${
                activeTab === "chat"
                  ? "border-[#0176d3] text-[#0176d3] bg-white"
                  : "border-transparent text-[#706e6b] hover:text-[#181818]"
              }`}
            >
              <MessageSquareIcon className="w-3.5 h-3.5" />
              <span>Web / Chat Cases</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  activeTab === "chat"
                    ? "bg-[#eef4ff] text-[#0176d3]"
                    : "bg-[#ecebea] text-[#444444]"
                }`}
              >
                {chatScenarios.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("email")}
              className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors ${
                activeTab === "email"
                  ? "border-[#0176d3] text-[#0176d3] bg-white"
                  : "border-transparent text-[#706e6b] hover:text-[#181818]"
              }`}
            >
              <MailIcon className="w-3.5 h-3.5" />
              <span>Email Cases</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  activeTab === "email"
                    ? "bg-[#eef4ff] text-[#0176d3]"
                    : "bg-[#ecebea] text-[#444444]"
                }`}
              >
                {emailScenarios.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowNewCaseForm((v) => !v)}
              className="ml-auto px-3 py-1 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-[11px] font-semibold transition-colors"
            >
              {showNewCaseForm ? "Cancel" : "+ New Case"}
            </button>
          </div>

          {showNewCaseForm && (
            <form
              onSubmit={handleCreateCustomCase}
              className="shrink-0 p-4 bg-[#f8fafc] border-b border-[#dddbda] space-y-2.5 animate-panel-in"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#181818]">
                  New Case Intake (Live Precedent Discovery)
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setNewCaseChannel("chat")}
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      newCaseChannel === "chat"
                        ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                        : "bg-white border-[#dddbda] text-[#444444]"
                    }`}
                  >
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewCaseChannel("email")}
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      newCaseChannel === "email"
                        ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                        : "bg-white border-[#dddbda] text-[#444444]"
                    }`}
                  >
                    Email
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Customer name (e.g. Jordan Taylor)"
                  className="rounded border border-[#dddbda] bg-white px-2.5 py-1.5 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                />
                <input
                  type="text"
                  value={newCaseEnv}
                  onChange={(e) => setNewCaseEnv(e.target.value)}
                  placeholder="Environment / Version (e.g. Cloud Storage, gcloud CLI 500.0.0)"
                  className="rounded border border-[#dddbda] bg-white px-2.5 py-1.5 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
                />
              </div>

              <input
                type="text"
                required
                value={newCaseTitle}
                onChange={(e) => setNewCaseTitle(e.target.value)}
                placeholder="Case title / subject (required)..."
                className="w-full rounded border border-[#dddbda] bg-white px-2.5 py-1.5 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3]"
              />

              <textarea
                rows={2}
                required
                value={newCaseDescription}
                onChange={(e) => setNewCaseDescription(e.target.value)}
                placeholder="Enter customer problem description to fetch similar cases, bugs & playbooks..."
                className="w-full rounded border border-[#dddbda] bg-white px-2.5 py-1.5 text-xs text-[#181818] focus:outline-none focus:border-[#0176d3] resize-none"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] text-white text-xs font-semibold transition-colors"
                >
                  Open Case &amp; Fetch Precedents
                </button>
              </div>
            </form>
          )}

          {/* Case List */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#ecebea]">
            {visibleScenarios.map((sc) => {
              const msgs = messagesByTicket[sc.id] || [];
              const lastMsg = [...msgs]
                .reverse()
                .find((m) => m.sender !== "system");
              const isP1 = sc.priority.startsWith("P1");
              const isOnline = !sc.priority.startsWith("P3");
              const isEmail = sc.channel === "email";

              return (
                <button
                  key={sc.id}
                  onClick={() => handleOpenCase(sc.id)}
                  className="w-full px-6 py-3.5 flex items-center gap-4 text-left hover:bg-[#f8fafc] active:scale-[0.995] transition-all group"
                >
                  {/* Avatar */}
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] text-xs font-bold flex items-center justify-center">
                      {sc.customerInitials}
                    </div>
                    {isEmail ? (
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0176d3] text-white border-2 border-white flex items-center justify-center">
                        <MailIcon className="w-2.5 h-2.5" />
                      </span>
                    ) : (
                      <span
                        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${
                          isOnline ? "bg-[#2e844a]" : "bg-[#b0adab]"
                        }`}
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-[#181818] truncate group-hover:text-[#0176d3] transition-colors">
                          {sc.customerName}
                        </span>
                        {isEmail && sc.customerEmail && (
                          <span className="text-[11px] text-[#706e6b] truncate hidden sm:inline">
                            &lt;{sc.customerEmail}&gt;
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-[#706e6b] shrink-0">
                          {sc.ticketId}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                            isP1
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-[#f3f3f3] text-[#444444] border-[#dddbda]"
                          }`}
                        >
                          {sc.priority.split(" ")[0]}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#706e6b] shrink-0">
                        {lastMsg?.timestamp || sc.slaRemaining}
                      </span>
                    </div>

                    <div className="text-xs font-medium text-[#3e3e3c] truncate mt-0.5 flex items-center gap-2">
                      <span className="truncate">
                        {isEmail ? sc.emailSubject || sc.title : sc.title}
                      </span>
                      {extractedDetailsByTicket[sc.id] && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#eef4ff] text-[#0176d3] border border-[#c9dfff] shrink-0">
                          Details Ready
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#706e6b] truncate mt-0.5">
                      {lastMsg ? `${lastMsg.name}: ${lastMsg.text}` : sc.customerRole}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const isCustomerOnline = !activeScenario.priority.startsWith("P3");

  // =========================================================
  // SCREEN 2: Salesforce White & Blue Case Workspace (Chat or Email)
  // =========================================================
  return (
    <div className="h-screen w-screen overflow-hidden bg-[#f3f3f3] text-[#181818] p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* LEFT WIDGET: Salesforce Email-to-Case OR Chat Conversation (8 cols) */}
      {isEmailCase ? (
        <EmailCaseView
          scenario={activeScenario}
          messages={currentMessages}
          simulatingClient={simulatingClient}
          extractingDetails={extractingDetails}
          contextExpanded={contextExpanded}
          setContextExpanded={setContextExpanded}
          onBack={() => setOpenCaseId(null)}
          onAutoExtract={handleAutoExtractDetails}
          emailTo={emailTo}
          setEmailTo={setEmailTo}
          emailCc={emailCc}
          setEmailCc={setEmailCc}
          emailSubject={emailSubject}
          setEmailSubject={setEmailSubject}
          composerText={composerText}
          onComposerChange={(val) => {
            setComposerText(val);
            setReviewWarning(null);
            if (val.trim() !== suggestedReply.trim()) {
              setInsertedReply(false);
            }
          }}
          reviewWarning={reviewWarning}
          reviewingSend={reviewingSend}
          insertedReply={insertedReply}
          onSendEmail={handleSendToCustomer}
          onSendAnyway={() => deliverMessage(composerText.trim(), false)}
          endRef={chatEndRef}
        />
      ) : (
        <section className="lg:col-span-8 flex flex-col h-full min-h-0 rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white overflow-hidden shadow-sm">
        {/* SLDS Conversation Header */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[#e5e5e5] bg-white space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setOpenCaseId(null)}
                className="px-2.5 py-1 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] active:scale-[0.97] text-xs font-medium text-[#0176d3] transition-all"
              >
                ← Cases
              </button>

              {/* Contact Avatar with Messenger Online Dot */}
              <div className="relative shrink-0">
                <div className="w-9 h-9 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] text-xs font-bold flex items-center justify-center">
                  {activeScenario.customerInitials}
                </div>
                <span
                  className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                    isCustomerOnline ? "bg-[#2e844a]" : "bg-[#b0adab]"
                  }`}
                />
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#181818]">
                    {activeScenario.customerName}
                  </span>
                  {/* Messenger-style small circle badge beside name */}
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#444444]">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isCustomerOnline ? "bg-[#2e844a]" : "bg-[#b0adab]"
                      }`}
                    />
                    {isCustomerOnline ? "Online" : "Offline"}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#f3f3f3] border border-[#dddbda] text-[#706e6b]">
                    {activeScenario.ticketId}
                  </span>
                </div>
                <p className="text-[11px] text-[#706e6b]">
                  {activeScenario.customerRole} • {activeScenario.title}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleAutoExtractDetails}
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
                {activeScenario.toolLinks.map((tool) => (
                  <a
                    key={tool.slug}
                    href={`/tools/${tool.slug}?ticket=${encodeURIComponent(
                      activeScenario.ticketId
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
                <strong>Internal Note:</strong> {activeScenario.internalNotes}
              </div>
            </div>
          )}
        </div>

        {/* SLDS Conversation Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 bg-[#fafaf9]">
          <div className="flex justify-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider px-3 py-0.5 rounded-full bg-white border border-[#dddbda] text-[#706e6b]">
              Today • Messaging Session
            </span>
          </div>

          {currentMessages.map((msg) => {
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
            if (isTsr) {
              return (
                <div
                  key={msg.id}
                  className="flex flex-col items-end animate-message-in"
                >
                  {msg.aiTag && (
                    <span className="mb-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3]">
                      {msg.aiTag}
                    </span>
                  )}
                  <div className="max-w-[74%] rounded-xl rounded-br-none px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-[#0176d3] text-white shadow-sm">
                    {msg.text}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 text-[10px] text-[#706e6b]">
                    <span>{msg.name}</span>
                    <span>• {msg.timestamp}</span>
                    {msg.shielded && (
                      <span className="text-[#2e844a] font-semibold">
                        • Verified
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            // Inbound Customer Message with Avatar beside bubble
            return (
              <div
                key={msg.id}
                className="flex items-end gap-2.5 animate-message-in"
              >
                <div className="relative shrink-0 mb-4">
                  <div
                    className="w-7 h-7 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] text-[10px] font-bold flex items-center justify-center"
                    title={msg.name}
                  >
                    {activeScenario.customerInitials}
                  </div>
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#fafaf9] ${
                      isCustomerOnline ? "bg-[#2e844a]" : "bg-[#b0adab]"
                    }`}
                  />
                </div>
                <div className="flex flex-col items-start max-w-[74%]">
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

          {simulatingClient && (
            <div className="flex items-end gap-2.5 animate-message-in">
              <div className="w-7 h-7 rounded-full bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] text-[10px] font-bold flex items-center justify-center shrink-0 mb-4">
                {activeScenario.customerInitials}
              </div>
              <div className="flex flex-col items-start">
                <div className="rounded-xl rounded-bl-none px-4 py-3 bg-white border border-[#dddbda] flex items-center gap-1.5 shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#706e6b] animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#706e6b] animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#706e6b] animate-bounce" />
                </div>
                <div className="mt-1 text-[10px] text-[#706e6b]">
                  {activeScenario.customerName} is typing...
                </div>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* SLDS Composer Footer */}
        <div className="shrink-0 p-3.5 border-t border-[#e5e5e5] bg-white space-y-2">
          {reviewWarning && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800 flex items-center justify-between gap-2 animate-panel-in">
              <span>{reviewWarning}</span>
              <button
                onClick={() => deliverMessage(composerText.trim(), false)}
                className="shrink-0 px-2.5 py-0.5 rounded bg-white hover:bg-red-100 border border-red-200 text-[10px] font-semibold text-red-800 active:scale-[0.97] transition-all"
              >
                Send Anyway
              </button>
            </div>
          )}

          <textarea
            rows={3}
            value={composerText}
            onChange={(e) => {
              setComposerText(e.target.value);
              setReviewWarning(null);
              if (e.target.value.trim() !== suggestedReply.trim()) {
                setInsertedReply(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendToCustomer();
              }
            }}
            placeholder="Write a message..."
            className="w-full rounded border border-[#dddbda] bg-white p-2.5 text-xs text-[#181818] placeholder:text-[#706e6b] focus:outline-none focus:border-[#0176d3] focus:ring-2 focus:ring-[#0176d3]/20 resize-none transition-all"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-[#706e6b]">
              {reviewingSend ? (
                <span className="text-[#0176d3] font-medium">
                  Checking message before sending...
                </span>
              ) : insertedReply ? (
                <span className="text-[#2e844a] font-medium flex items-center gap-1">
                  <CheckCircleIcon className="w-3.5 h-3.5" />
                  Reply ready to send
                </span>
              ) : isFirstTsrReply ? (
                <span className="text-[#706e6b]">First reply: onboarding, sent without checks</span>
              ) : (
                <span>Enter to send</span>
              )}
            </div>

            <button
              onClick={handleSendToCustomer}
              disabled={!composerText.trim() || reviewingSend}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] active:scale-[0.97] text-white text-xs font-semibold disabled:opacity-40 transition-all"
            >
              <SendIcon className="w-3.5 h-3.5" />
              {reviewingSend ? "Checking..." : "Send"}
            </button>
          </div>
        </div>
      </section>
      )}

      {/* RIGHT COLUMN: Service Replies + Bottom-Right Expandable Precedent Finder (4 cols) */}
      <aside className="lg:col-span-4 flex flex-col h-full min-h-0 gap-3">
        <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white overflow-hidden shadow-sm">
        {/* SLDS Card Header */}
        <div className="shrink-0 p-3.5 border-b border-[#e5e5e5] bg-white space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3] flex items-center justify-center">
                <ShieldCheckIcon className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold text-[#181818]">
                Service Replies
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {/* CES (Customer Experience Score 1-100%) Analyzer */}
              {(() => {
                const ces = cesByTicket[activeScenario.id] || {
                  score: getInitialCesForSentiment(activeScenario.clientSentiment),
                  delta: 0,
                  reason: "Initial customer experience score",
                };
                const hasInteraction =
                  currentMessages.some((m) => m.sender === "tsr") ||
                  currentMessages.filter((m) => m.sender === "customer").length >
                    1;
                const cesBadgeStyle =
                  ces.score >= 75
                    ? {
                        classes: "bg-[#ebf7ee] text-[#2e844a] border-[#b7e1c2]",
                        dot: "bg-[#2e844a]",
                      }
                    : ces.score >= 50
                    ? {
                        classes: "bg-[#fef7e0] text-[#8c6800] border-[#f5d576]",
                        dot: "bg-[#d97706]",
                      }
                    : {
                        classes: "bg-red-50 text-red-700 border-red-200",
                        dot: "bg-red-600",
                      };
                return (
                  <span
                    title={ces.reason}
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border transition-all ${cesBadgeStyle.classes}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${cesBadgeStyle.dot}`}
                    />
                    <span>
                      QA: {ces.score}%
                      {cesAnalyzingByTicket[activeScenario.id] ? " • AI" : ""}
                    </span>
                    {hasInteraction &&
                      ces.delta !== 0 &&
                      !cesAnalyzingByTicket[activeScenario.id] && (
                        <span className="font-mono text-[9px] opacity-90">
                          ({ces.delta > 0 ? `+${ces.delta}` : ces.delta}%)
                        </span>
                      )}
                  </span>
                );
              })()}

              {/* TSR Checks Toggle Button */}
              <button
                type="button"
                onClick={() => {
                  setChecksEnabled((prev) => !prev);
                  setReviewWarning(null);
                }}
                title="Toggle GuardianGate pre-send checks ON or OFF"
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-all active:scale-[0.97] ${
                  checksEnabled
                    ? "bg-[#ebf7ee] text-[#2e844a] border-[#b7e1c2] hover:bg-[#dcf2e2]"
                    : "bg-[#fef7e0] text-[#8c6800] border-[#f5d576] hover:bg-[#fdf0c4]"
                }`}
              >
                {checksEnabled ? "Checks: ON" : "Checks: OFF"}
              </button>
            </div>
          </div>

          {(() => {
            const ces = cesByTicket[activeScenario.id];
            const hasInteraction =
              currentMessages.some((m) => m.sender === "tsr") ||
              currentMessages.filter((m) => m.sender === "customer").length > 1;
            if (!ces || ces.delta === 0 || !hasInteraction) return null;
            const dropped = ces.delta < 0;
            return (
              <div
                className={`rounded border px-2.5 py-1 text-[10px] font-medium flex items-center justify-between gap-2 animate-panel-in ${
                  dropped
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-[#b7e1c2] bg-[#ebf7ee] text-[#1e5c31]"
                }`}
              >
                <span className="truncate">{ces.reason}</span>
                <span className="font-mono font-bold shrink-0">
                  {ces.delta > 0 ? `+${ces.delta}%` : `${ces.delta}%`}
                </span>
              </div>
            );
          })()}

          <div className="flex gap-1.5">
            <input
              type="text"
              value={optionalNote}
              onChange={(e) => setOptionalNote(e.target.value)}
              placeholder="Optional instruction..."
              className="flex-1 min-w-0 rounded border border-[#dddbda] bg-white px-2.5 py-1.5 text-xs text-[#181818] placeholder:text-[#706e6b] focus:outline-none focus:border-[#0176d3] transition-all"
            />
            <button
              onClick={handleDraftReply}
              disabled={aiBusy}
              className="px-3 py-1.5 rounded bg-[#0176d3] hover:bg-[#014486] active:scale-[0.97] text-white text-xs font-semibold shrink-0 disabled:opacity-50 transition-all"
            >
              {loadingDraft ? "Drafting..." : isEmailCase ? "Draft Email" : "Draft Reply"}
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-[#fafaf9]">
          {/* Always-Visible 5-Parameter Governance Checklist + Additional Checks */}
          <GovernanceChecklistCard
            analysis={lastAnalysisByTicket[activeScenario.id] || null}
            checking={reviewingSend}
            checksEnabled={checksEnabled}
            hasDraftText={Boolean(composerText.trim())}
            onRunCheck={handleCheckDraft}
            expandedTraps={expandedTraps}
            onToggleTrap={toggleTrapExpand}
            smeRequested={smeRequested}
            onRequestSme={() => setSmeRequested(true)}
          />

          {/* Extracted Case Details Card (Right Panel, High Readability) */}
          {extractedDetailsByTicket[activeScenario.id] && (
            <div className="rounded border border-[#c9dfff] bg-white p-3.5 space-y-2.5 shadow-xs animate-panel-in">
              <div className="flex items-center justify-between border-b border-[#ecebea] pb-2">
                <span className="text-xs font-bold text-[#014486]">
                  Extracted Case Details
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#eef4ff] text-[#0176d3] border border-[#c9dfff]">
                  AI • Auto-Intake
                </span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-1.5 border-b border-[#ecebea]">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                      Customer Email
                    </span>
                    <span className="text-[#0176d3] font-medium mt-0.5 break-all">
                      {extractedDetailsByTicket[activeScenario.id].customerEmail}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                      Domain / Tenant
                    </span>
                    <span className="text-[#181818] font-mono text-[11px] mt-0.5 break-all">
                      {extractedDetailsByTicket[activeScenario.id].domain}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                    Environment
                  </span>
                  <span className="text-[#181818] leading-snug mt-0.5">
                    {extractedDetailsByTicket[activeScenario.id].environment}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                    Symptom
                  </span>
                  <span className="text-[#181818] leading-snug mt-0.5">
                    {extractedDetailsByTicket[activeScenario.id].symptom}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                    Impact
                  </span>
                  <span className="text-[#181818] leading-snug mt-0.5">
                    {extractedDetailsByTicket[activeScenario.id].impact}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                    Recent Changes
                  </span>
                  <span className="text-[#181818] leading-snug mt-0.5">
                    {extractedDetailsByTicket[activeScenario.id].recentChanges}
                  </span>
                </div>
              </div>
            </div>
          )}

          {aiBusy ? (
            <div className="space-y-3 animate-panel-in">
              <div className="rounded border border-[#dddbda] bg-white p-3.5 space-y-2.5">
                <div className="text-xs font-medium text-[#0176d3]">
                  {reviewingSend
                    ? "Checking your message..."
                    : "Drafting a short, safe reply..."}
                </div>
                <div className="h-2.5 rounded slds-shimmer w-4/5" />
                <div className="h-2.5 rounded slds-shimmer w-3/5" />
              </div>
            </div>
          ) : !suggestedReply && !flaggedAnalysis ? (
            <div className="rounded border border-dashed border-[#dddbda] bg-white p-6 text-center space-y-1.5">
              <p className="text-xs font-semibold text-[#3e3e3c]">
                Ready to draft
              </p>
              <p className="text-[11px] text-[#706e6b]">
                Click <strong>Draft Reply</strong> for a short, customer-ready response—or type your own in the chat.
              </p>
            </div>
          ) : (
            <div className="space-y-3 animate-panel-in">
              {/* Short & Sweet Suggested Reply */}
              {suggestedReply && (
                <div className="rounded border border-[#dddbda] bg-white p-3 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#181818]">
                      {flaggedAnalysis ? "Safer Reply" : "Suggested Reply"}
                    </span>
                    <button
                      onClick={handleInsertIntoComposer}
                      className="px-2.5 py-1 rounded bg-[#0176d3] hover:bg-[#014486] active:scale-[0.97] text-white text-[11px] font-semibold transition-all"
                    >
                      {insertedReply ? "✓ Inserted" : "Insert into Composer"}
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={suggestedReply}
                    onChange={(e) => {
                      setSuggestedReply(e.target.value);
                      if (insertedReply) setComposerText(e.target.value);
                    }}
                    className="w-full rounded border border-[#dddbda] bg-[#fafaf9] p-2.5 text-xs text-[#181818] leading-relaxed focus:outline-none focus:border-[#0176d3] resize-none transition-all"
                  />
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* BOTTOM-RIGHT EXPANDABLE WIDGET: Case Intelligence & Precedent Finder */}
        <PrecedentFinderWidget
          ticketId={activeScenario.ticketId}
          data={precedentsByTicket[activeScenario.id] || null}
          loading={loadingPrecedents && !precedentsByTicket[activeScenario.id]}
          onUseInReply={(match: PrecedentMatch) => {
            const stepsText = match.steps.join(" ");
            setOptionalNote(`Use ${match.id}: ${stepsText}`);
            setSuggestedReply(
              `Hi ${activeScenario.customerName.split(" ")[0]},\n\nBased on ${match.id} (${match.title}), here are the recommended next steps:\n${match.steps.map((s) => `- ${s}`).join("\n")}`
            );
            setInsertedReply(false);
          }}
          onUseAgentText={(text: string) => {
            setOptionalNote(text);
            setSuggestedReply(text);
            setInsertedReply(false);
          }}
        />
      </aside>
    </div>
  );
}
