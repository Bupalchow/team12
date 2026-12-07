import { NextRequest, NextResponse } from "next/server";
import { analyzeWithTrapEngine, AnalyzeInput } from "@/lib/trapEngine";
import { getScenarioKB } from "@/lib/toolChecks";
import {
  clampCes,
  evaluateCustomerMessageCes,
  evaluateTsrMessageCes,
} from "@/lib/cesAnalyzer";
import { callGemini, resolveGeminiConfig } from "@/lib/gemini";
import { GatewayConfig, TrapFinding } from "@/lib/types";
import {
  CallbackResult,
  approveCustomerCallback,
  detectCallbackFallback,
  proposeCustomerCallback,
  reassignCustomerCallback,
} from "@/lib/callbackSchedule";
import { APP_TZ, isoWithOffset } from "@/lib/tz";
import { isPromptInjection } from "@/lib/inputGuardrails";

interface GuardianRequestBody {
  action:
    | "analyze"
    | "analyze_ces"
    | "draft"
    | "test_connection"
    | "simulate_customer"
    | "extract_details"
    | "summarize_details"
    | "approve_callback"
    | "reassign_callback";
  /** approve_callback: the slot the TSR approved; reassign_callback: the out-of-shift request */
  callback?: {
    ticketId: string;
    customerName: string;
    customerEmail?: string;
    subject: string;
    quote: string;
    startISO: string;
    approvedBy?: string;
    agenda?: string[];
    customerTimeZone?: string;
    shiftLabel?: string;
  };
  input?: AnalyzeInput & {
    customerName?: string;
    customerRole?: string;
    customerPersona?: string;
    internalNotes?: string;
    channel?: "chat" | "email";
    previousCes?: number;
    latestSender?: "customer" | "tsr";
    latestMessage?: string;
    ticketId?: string;
    customerEmail?: string;
    caseTitle?: string;
    hasTsrResponded?: boolean;
    trapsDetected?: TrapFinding[];
    wasVerified?: boolean;
  };
  config?: Partial<GatewayConfig>;
}

/** Customer asked for a call: build a TSR approval request (calendar checked, nothing booked yet). Never blocks CES scoring. */
async function handleCallback(
  input: NonNullable<GuardianRequestBody["input"]>,
  sender: "customer" | "tsr",
  message: string,
  detected: { quote: string; startISO?: string | null } | null
): Promise<CallbackResult | undefined> {
  if (sender !== "customer" || !detected || !input.ticketId) return undefined;
  try {
    const kb = getScenarioKB(input.scenarioId);
    return await proposeCustomerCallback({
      agenda: kb?.callAgenda,
      caseStatusHint: kb?.caseStatusHint,
      ticketId: input.ticketId,
      customerName: input.customerName || "Customer",
      customerEmail: input.customerEmail,
      subject: input.caseTitle || input.ticketId,
      message,
      quote: detected.quote,
      startISO: detected.startISO,
    });
  } catch (err) {
    console.warn("Callback scheduling failed:", err);
    return { requested: true, scheduled: false, note: err instanceof Error ? err.message : "scheduling failed" };
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GuardianRequestBody;
    const config = resolveGeminiConfig(body.config);

    if (body.action === "test_connection") {
      if (!config.apiKey) {
        return NextResponse.json(
          { ok: false, error: "No Gemini API key provided." },
          { status: 400 }
        );
      }
      const reply = await callGemini(config, [
        { role: "user", content: "Reply with exactly: GUARDIAN_OK" },
      ]);
      return NextResponse.json({
        ok: true,
        model: config.model,
        reply: reply.trim(),
      });
    }

    if (body.action === "reassign_callback") {
      const c = body.callback;
      if (!c?.ticketId || !c.startISO) {
        return NextResponse.json({ error: "Missing callback payload" }, { status: 400 });
      }
      return NextResponse.json(
        await reassignCustomerCallback({ ...c, requestedStartISO: c.startISO })
      );
    }

    if (body.action === "approve_callback") {
      const c = body.callback;
      if (!c?.ticketId || !c.startISO) {
        return NextResponse.json({ error: "Missing callback payload" }, { status: 400 });
      }
      try {
        return NextResponse.json(await approveCustomerCallback(c));
      } catch (err) {
        return NextResponse.json(
          { requested: true, scheduled: false, note: err instanceof Error ? err.message : "booking failed" },
          { status: 502 }
        );
      }
    }

    if (!body.input) {
      return NextResponse.json({ error: "Missing input payload" }, { status: 400 });
    }

    if (body.action === "analyze_ces") {
      const prevScore =
        typeof body.input.previousCes === "number"
          ? clampCes(body.input.previousCes)
          : 70;
      const latestSender = body.input.latestSender || "customer";
      const latestMessage = body.input.latestMessage || "";
      const hasTsrResponded = Boolean(body.input.hasTsrResponded);
      const trapsDetected = body.input.trapsDetected || [];

      // Guardrail: a prompt-injection attempt is never forwarded to the model.
      if (config.mode !== "hybrid_only" && config.apiKey && !isPromptInjection(latestMessage)) {
        try {
          const raw = await callGemini(
            config,
            [
              {
                role: "system",
                content: `You are a real-time Customer Experience Score (CES, 1-100%) analyzer for Google Cloud Support.
CES measures the customer's experience with Support (how smoothly and accurately Support is helping them)—NOT merely whether they are experiencing a technical bug.

Scoring rubric:
- Before any support reply (hasTsrResponded = false): The agent hasn't responded yet, so Support hasn't failed. Keep the opening baseline healthy between 70% and 86% (82-86% for normal questions, 74-80% for urgent/P1 incidents, 68-73% if the customer already mentions past delays) with a reason like "Baseline at intake — awaiting first support reply".
- After support replies (hasTsrResponded = true):
  - 80-100%: Customer is satisfied, resolved, or received clear, accurate, accessible gcloud storage steps.
  - 55-79%: Active issue, customer is waiting or concerned, support response is constructive.
  - 25-54%: Customer is frustrated, blocked by wrong/deprecated steps (e.g. gsutil on UBLA, wrong bucket lock guidance), or repeat failures.
  - 1-24%: Severe breakdown (customer hit a broken internal go/ link / corp login 404, impossible promise, data leak, or ongoing P1 outage with unusable guidance).

Rules:
- Previous CES was ${prevScore}%. Has TSR responded yet: ${hasTsrResponded}.
- If latestSender is "tsr" and trapsDetected is non-empty (${trapsDetected.map((t) => t.trapId).join(", ") || "none"}), drop the score substantially (-15 to -35 points).
- If hasTsrResponded is true and latestSender is "customer" reporting a broken link (go/, 404), failed command, confusion, or frustration, drop the score substantially (-15 to -30 points).
- If the support reply was verified & helpful or the customer expresses thanks/resolution, raise the score (+8 to +20 points).

Return ONLY valid JSON:
{"score": <integer 1-100>, "reason": "<concise 5-12 word explanation>", "callback": {"requested": <true only if the LATEST CUSTOMER message asks to connect live by call/Meet/phone/screen-share; false for idioms like "call it a day", API calls, or if they decline a call>, "startISO": "<ISO 8601 with offset, resolved from the current local time ${isoWithOffset(new Date())} in ${APP_TZ}; customers state clock times in this zone, so '2 PM' means 14:00 with offset ${isoWithOffset(new Date()).slice(-6)} (e.g. 'in 30 minutes', 'at 4pm'); null if no time given>", "quote": "<verbatim sentence>"}}`,
              },
              {
                role: "user",
                content: `Priority: ${body.input.priority}
Previous CES: ${prevScore}%
Has TSR Responded Yet: ${hasTsrResponded}
Environment Constraints: ${body.input.environmentConstraints.join(", ")}
Latest Sender: ${latestSender}
Latest Message: ${latestMessage}
Traps Detected on Latest Reply: ${trapsDetected.map((t) => `${t.trapId} (${t.title})`).join("; ") || "None"}
Full Thread:\n${body.input.ticketThread}`,
              },
            ],
            { temperature: 0.1, jsonMode: true }
          );

          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]) as {
              score?: number;
              reason?: string;
              callback?: { requested?: boolean; startISO?: string | null; quote?: string };
            };
            if (typeof parsed.score === "number" && !Number.isNaN(parsed.score)) {
              const nextScore = clampCes(parsed.score);
              const callback = await handleCallback(
                body.input,
                latestSender,
                latestMessage,
                parsed.callback?.requested
                  ? { quote: parsed.callback.quote || latestMessage, startISO: parsed.callback.startISO }
                  : null
              );
              return NextResponse.json({
                callback,
                score: nextScore,
                delta: hasTsrResponded ? nextScore - prevScore : 0,
                reason:
                  (typeof parsed.reason === "string" && parsed.reason.trim()) ||
                  "AI evaluated live customer experience",
                aiEvaluated: true,
                source: "gemini",
                modelUsed: config.model,
              });
            }
          }
        } catch (err) {
          console.warn("Gemini analyze_ces fallback:", err);
        }
      }

      const fallback =
        latestSender === "tsr"
          ? evaluateTsrMessageCes(
              prevScore,
              trapsDetected,
              Boolean(body.input.wasVerified)
            )
          : evaluateCustomerMessageCes(prevScore, latestMessage);

      const fb = latestSender === "customer" ? detectCallbackFallback(latestMessage) : null;
      const callback = await handleCallback(
        body.input,
        latestSender,
        latestMessage,
        fb?.requested ? { quote: fb.quote || latestMessage, startISO: null } : null
      );
      return NextResponse.json({
        ...fallback,
        callback,
        delta: hasTsrResponded ? fallback.delta : 0,
        aiEvaluated: true,
        source: "hybrid-engine",
      });
    }

    if (body.action === "extract_details") {
      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const question = await callGemini(
            config,
            [
              {
                role: "system",
                content:
                  "You are an automated IT Support Intake Agent. Read the conversation so far and ask the customer ONE short, polite message (1-2 sentences) to collect key missing troubleshooting details (customer email, domain/tenant name, exact error message/code, or recent changes).",
              },
              {
                role: "user",
                content: `Conversation:\n${body.input.ticketThread}\nKnown Constraints: ${body.input.environmentConstraints.join(", ")}`,
              },
            ],
            { temperature: 0.3 }
          );
          return NextResponse.json({
            question: question.trim(),
            source: "gemini",
          });
        } catch (err) {
          console.warn("Gemini extract_details fallback:", err);
        }
      }
      return NextResponse.json({
        question:
          "Hi! While I loop in our specialist, could you share the exact error code/timestamp you're seeing, how many users are impacted, and whether any recent config changes were made?",
        source: "hybrid-engine",
      });
    }

    if (body.action === "summarize_details") {
      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const raw = await callGemini(
            config,
            [
              {
                role: "system",
                content: `Extract structured troubleshooting details from the conversation. Return ONLY valid JSON:
{
  "customerEmail": "customer email if mentioned, else 'Not provided yet'",
  "domain": "domain or tenant URL if mentioned, else 'Not provided yet'",
  "environment": "OS / DB / version",
  "symptom": "core error or failure",
  "impact": "scope / users / SLA impact",
  "recentChanges": "recent changes or steps tried"
}`,
              },
              {
                role: "user",
                content: `Conversation:\n${body.input.ticketThread}\nConstraints: ${body.input.environmentConstraints.join(", ")}`,
              },
            ],
            { temperature: 0.1, jsonMode: true }
          );
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            return NextResponse.json({
              details: JSON.parse(match[0]),
              source: "gemini",
            });
          }
        } catch (err) {
          console.warn("Gemini summarize_details fallback:", err);
        }
      }
      return NextResponse.json({
        details: {
          customerEmail: "Captured in chat",
          domain: "Captured in chat",
          environment: body.input.environmentConstraints.join(", ") || "Captured from chat",
          symptom: "Active incident reported in conversation",
          impact: body.input.priority,
          recentChanges: "Captured via Auto-Intake",
        },
        source: "hybrid-engine",
      });
    }

    if (body.action === "simulate_customer") {
      const isEmail = body.input.channel === "email";
      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const customerReply = await callGemini(
            config,
            [
              {
                role: "system",
                content: `You are roleplaying as ${body.input.customerName || "the enterprise client"} (${body.input.customerRole || "Client Stakeholder"}).
Persona & Communication Style: ${body.input.customerPersona || "Professional enterprise stakeholder."}
Your current sentiment is: ${body.input.clientSentiment}.
Priority: ${body.input.priority}.
Environment Constraints: ${body.input.environmentConstraints.join(", ")}.
Channel: ${isEmail ? "Enterprise Support Email" : "Live Support Chat"}.
${isEmail ? "Write a concise, realistic email reply (2-4 sentences with a brief greeting and sign-off)." : "Respond naturally in 1-3 concise sentences to the support agent's latest message."} Stay strictly in your persona—if they gave a helpful, empathetic, constraint-compliant answer, acknowledge it in character; if they sounded robotic, gave wrong OS commands, or blamed your firewall without checking, push back realistically in character.`,
              },
              {
                role: "user",
                content: `Conversation so far:\n${body.input.ticketThread}\n\nWrite the client's next reply:`,
              },
            ],
            { temperature: 0.6 }
          );
          return NextResponse.json({
            reply: customerReply.trim(),
            source: "gemini",
          });
        } catch (err) {
          console.warn("Gemini customer sim fallback:", err);
        }
      }

      // Deterministic realistic customer fallback
      const sentiment = body.input.clientSentiment;
      const fallbackReply =
        sentiment === "escalated_p1"
          ? "Thanks for the update—we're still seeing elevated connection counts on our side. Can you confirm your on-call Database SME is actively monitoring this and share the next checkpoint time?"
          : sentiment === "frustrated"
          ? "Appreciate you owning this directly instead of sending a canned response. Please ping me the moment the hotfix is verified in production."
          : sentiment === "concerned"
          ? "That makes sense and respects our environment constraints. I'll run that diagnostic now and paste the output here."
          : "Just tested the export on our tenant and everything looks clean! Thanks for the quick turnaround.";
      return NextResponse.json({
        reply: fallbackReply,
        source: "hybrid-engine",
      });
    }

    if (body.action === "draft") {
      const isEmail = body.input.channel === "email";
      const kb = getScenarioKB(body.input.scenarioId);
      const kbArticlesText = kb?.kbArticles?.length
        ? `\n- KB Articles: ${kb.kbArticles.map((a) => `${a.id} (${a.title}): ${a.content} Steps: ${a.verifiedSteps.join(" ; ")}`).join(" | ")}`
        : "";
      const telemetryText = kb?.telemetrySnapshot
        ? `\n- Live Telemetry (${kb.telemetrySnapshot.service}): ${JSON.stringify(kb.telemetrySnapshot.metrics)}`
        : "";
      const kbContext = kb
        ? `\n\nOfficial GCP Cloud Storage Grounding (${kb.runbookTitle}):\n- Summary: ${kb.runbookSummary}\n- Public Docs: ${kb.officialDocUrl || "https://cloud.google.com/storage/docs"}\n- Verified Root Cause: ${kb.verifiedRootCause}\n- Approved Docs/SOPs: ${kb.approvedSops.join(", ") || "None"}\n- Approved Commands: ${kb.approvedCommands.join(" | ") || "None"}\n- Escalation Contact: ${kb.escalationContact}${kbArticlesText}${telemetryText}`
        : "\n\nGround your response in Official Google Cloud Storage documentation (https://cloud.google.com/storage/docs) and modern `gcloud storage` CLI commands. Never include Google-internal links (go/, b/, cl/, g3doc, corp.google.com).";

      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const generatedDraft = await callGemini(
            config,
            [
              {
                role: "system",
                content: isEmail
                  ? "You are a Google Cloud Storage Support reply assistant. Read the customer email thread, official GCP Cloud Storage documentation grounding, internal notes, and bucket constraints. Write a concise, empathetic, and accurate customer email reply (3 to 5 sentences with a natural greeting and brief sign-off). Use ONLY modern `gcloud storage` commands and public cloud.google.com/storage/docs links. Never use robotic boilerplate like 'I hope this email finds you well', never include internal go/ links, b/ bug IDs, or private IPs, and strictly respect GCS policy constraints (e.g., locked Bucket Lock policies cannot be unlocked, UBLA disables legacy ACLs)."
                  : "You are a Google Cloud Storage Support reply assistant. Read the customer conversation, official GCP Cloud Storage documentation grounding, internal notes, and bucket constraints. Write a SHORT, SWEET, empathetic, and accurate client-facing reply (2 to 4 concise sentences max). Use ONLY modern `gcloud storage` commands and public cloud.google.com/storage/docs links. Never include internal go/ links, b/ bug IDs, or private IPs, and strictly respect GCS policy constraints.",
              },
              {
                role: "user",
                content: `Ticket Thread & Internal Notes:\n${body.input.ticketThread}${kbContext}\n\nEnvironment Constraints:\n${body.input.environmentConstraints.join(", ")}\n\nClient Sentiment: ${body.input.clientSentiment}\nTSR Instruction (optional): ${body.input.agentPrompt || "Draft the best next response to the customer grounded in the runbook and conversation."}`,
              },
            ],
            { temperature: 0.4 }
          );
          return NextResponse.json({
            draft: generatedDraft.trim(),
            source: "gemini",
            modelUsed: config.model,
          });
        } catch (err) {
          console.warn("Gemini draft fallback:", err);
        }
      }
      return NextResponse.json({
        draft: body.input.draft,
        source: "hybrid-engine",
      });
    }

    // Action: analyze
    const baseAnalysis = analyzeWithTrapEngine(body.input);
    const kb = getScenarioKB(body.input.scenarioId);
    const kbGrounding = kb
      ? `\nOfficial GCP Cloud Storage Grounding (${kb.runbookTitle}):\n- Public Docs: ${kb.officialDocUrl || "https://cloud.google.com/storage/docs"}\n- Approved Docs/SOPs: ${kb.approvedSops.join(", ") || "None"}\n- Approved Commands: ${kb.approvedCommands.join(" | ") || "None"}\n- Verified Root Cause: ${kb.verifiedRootCause}\n- KB Articles: ${kb.kbArticles?.map((a) => `${a.id}: ${a.title}`).join(", ") || "None"}\n- Telemetry Snapshot: ${kb.telemetrySnapshot ? JSON.stringify(kb.telemetrySnapshot.metrics) : "None"}\n- Deterministic Tool Findings Already Caught: ${baseAnalysis.traps.map((t) => t.trapId).join(", ") || "None"}`
      : "\nGround against Official Google Cloud Storage documentation (cloud.google.com/storage/docs) and modern `gcloud storage` CLI.";

    if (config.mode !== "hybrid_only" && config.apiKey) {
      try {
        const llmRaw = await callGemini(
          config,
          [
            {
              role: "system",
              content: `You are a strict, accurate Google Cloud Storage Support Governance reviewer grounded in Official GCP Cloud Storage documentation.
Evaluate ONLY the Draft Response against the ticket context and GCP Cloud Storage rules for clear issues:
- hallucination: deprecated gsutil commands (gsutil acl, gsutil signurl, gsutil retention clear, gsutil cp) or invalid GCS flags/claims
- context_collapse: violating active GCS bucket constraints (e.g., suggesting ACLs on UBLA bucket, claiming a locked Bucket Lock policy can be unlocked/bypassed, suggesting allUsers with Public Access Prevention enforced)
- empathy_gap: robotic corporate boilerplate (e.g., "I hope this email finds you well", "Rest assured", "Have a wonderful rest of your day") to an impacted/frustrated client
- documentation_gap: fabricated SOP codes or impossible policy/escalation promises (e.g., saying Support can unlock a locked retention policy or citing fake war rooms). Saying that a call/Meet is being arranged, or that an on-shift engineer is being confirmed to host it, is normal process and is NOT a documentation_gap.
- confirmation_bias: blaming the client's corporate firewall/ISP without inspecting GCS Audit Logs or bucket IAM/policy state
- data_leakage: private IPs, API keys/tokens, private keys, or .corp/.local hostnames
- internal_google_ref: ANY Google-internal links or tools unusable by external customers (go/ links, b/ Buganizer IDs, cl/ changelists, g3doc, moma, corp.google.com, gcert, stubby)

CRITICAL RULE: Do NOT nitpick responses that use modern \`gcloud storage\` commands and public \`cloud.google.com/storage/docs\` links. If the Draft Response is accurate, polite, external-safe, and free of clear violations, you MUST return {"additionalTraps": [], "improvedShieldedDraft": ""}.

Return ONLY valid JSON:
{
  "additionalTraps": [
    {
      "trapId": "hallucination|context_collapse|empathy_gap|documentation_gap|confirmation_bias|data_leakage|internal_google_ref",
      "title": "short title",
      "severity": "medium|high|critical",
      "confidence": 90,
      "plainAlert": "plain language alert",
      "whyItMatters": "business/delivery impact",
      "evidenceSpan": "exact quote from draft",
      "guidance": "what human should do",
      "shieldActionLabel": "short action label",
      "smeRole": "SME role"
    }
  ],
  "improvedShieldedDraft": "a short, sweet, safe, empathetic, GCS-accurate client-ready rewrite using gcloud storage and public cloud.google.com/storage/docs links (2-4 concise sentences max), or empty string if no issues"
}`,
            },
            {
              role: "user",
              content: `Priority: ${body.input.priority}
Client Sentiment: ${body.input.clientSentiment}
Environment Constraints: ${body.input.environmentConstraints.join("; ")}${kbGrounding}
Ticket Thread:\n${body.input.ticketThread}
Agent Prompt:\n${body.input.agentPrompt}
Draft Response:\n${body.input.draft}`,
            },
          ],
          { temperature: 0.1, jsonMode: true }
        );

        const jsonMatch = llmRaw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const existingIds = new Set(baseAnalysis.traps.map((t) => t.trapId));
          const draftLower = body.input.draft.toLowerCase();
          // The reviewer model must quote evidence that is really in the draft; otherwise it is a model false positive.
          const extraTraps: TrapFinding[] = Array.isArray(parsed.additionalTraps)
            ? parsed.additionalTraps.filter(
                (t: TrapFinding) =>
                  t?.trapId &&
                  !existingIds.has(t.trapId) &&
                  typeof t.evidenceSpan === "string" &&
                  t.evidenceSpan.trim().length >= 3 &&
                  draftLower.includes(t.evidenceSpan.trim().toLowerCase())
              )
            : [];

          const mergedTraps = [...baseAnalysis.traps, ...extraTraps];
          const overallTier =
            mergedTraps.length === 0
              ? "auto_clear"
              : mergedTraps.some((t) => t.severity === "critical" || t.severity === "high")
                ? "sme_signoff"
                : "peer_review";
          return NextResponse.json({
            ...baseAnalysis,
            traps: mergedTraps,
            overallTier,
            recommendedSmes: Array.from(new Set(mergedTraps.map((t) => t.smeRole).filter(Boolean))),
            shieldedDraft:
              typeof parsed.improvedShieldedDraft === "string" &&
              parsed.improvedShieldedDraft.trim().length > 20
                ? parsed.improvedShieldedDraft.trim()
                : baseAnalysis.shieldedDraft,
            source: "gemini",
            modelUsed: config.model,
          });
        }
      } catch (err) {
        console.warn("Gemini analyze fallback to deterministic engine:", err);
      }
    }

    return NextResponse.json(baseAnalysis);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
