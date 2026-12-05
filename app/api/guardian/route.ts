import { NextRequest, NextResponse } from "next/server";
import { analyzeWithTrapEngine, AnalyzeInput } from "@/lib/trapEngine";
import { getScenarioKB } from "@/lib/toolChecks";
import { GatewayConfig, TrapFinding } from "@/lib/types";

interface GuardianRequestBody {
  action:
    | "analyze"
    | "draft"
    | "test_connection"
    | "simulate_customer"
    | "extract_details"
    | "summarize_details";
  input?: AnalyzeInput & {
    customerName?: string;
    customerRole?: string;
    customerPersona?: string;
    internalNotes?: string;
    channel?: "chat" | "email";
  };
  config?: Partial<GatewayConfig>;
}

async function callLiteLLM(
  config: GatewayConfig,
  messages: { role: "system" | "user"; content: string }[],
  temperature = 0.2
): Promise<string> {
  // Contest requirement: allow self-signed / enterprise proxy certs on genailab.tcs.in
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const endpoint = `${baseUrl}/v1/chat/completions`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model || "azure/genailab-maas-gpt-4.1",
        messages,
        temperature,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`LiteLLM HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from LiteLLM gateway");
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GuardianRequestBody;
    const config: GatewayConfig = {
      baseUrl: body.config?.baseUrl || process.env.LITELLM_BASE_URL || "https://genailab.tcs.in",
      apiKey: body.config?.apiKey || process.env.LITELLM_API_KEY || "",
      model: body.config?.model || process.env.LITELLM_MODEL || "azure/genailab-maas-gpt-4.1",
      mode: body.config?.mode || "auto",
    };

    if (body.action === "test_connection") {
      if (!config.apiKey) {
        return NextResponse.json(
          { ok: false, error: "No LiteLLM API key provided." },
          { status: 400 }
        );
      }
      const reply = await callLiteLLM(config, [
        { role: "user", content: "Reply with exactly: GUARDIAN_OK" },
      ]);
      return NextResponse.json({
        ok: true,
        model: config.model,
        reply: reply.trim(),
      });
    }

    if (!body.input) {
      return NextResponse.json({ error: "Missing input payload" }, { status: 400 });
    }

    if (body.action === "extract_details") {
      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const question = await callLiteLLM(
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
            0.3
          );
          return NextResponse.json({
            question: question.trim(),
            source: "litellm",
          });
        } catch (err) {
          console.warn("LiteLLM extract_details fallback:", err);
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
          const raw = await callLiteLLM(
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
            0.1
          );
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            return NextResponse.json({
              details: JSON.parse(match[0]),
              source: "litellm",
            });
          }
        } catch (err) {
          console.warn("LiteLLM summarize_details fallback:", err);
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
          const customerReply = await callLiteLLM(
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
            0.6
          );
          return NextResponse.json({
            reply: customerReply.trim(),
            source: "litellm",
          });
        } catch (err) {
          console.warn("LiteLLM customer sim fallback:", err);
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
        ? `\n\nGrounded Runbook (${kb.runbookTitle}):\n- Summary: ${kb.runbookSummary}\n- Verified Root Cause: ${kb.verifiedRootCause}\n- Approved SOPs: ${kb.approvedSops.join(", ") || "None"}\n- Approved Commands: ${kb.approvedCommands.join(" | ") || "None"}\n- Escalation Contact: ${kb.escalationContact}${kbArticlesText}${telemetryText}`
        : "";

      if (config.mode !== "hybrid_only" && config.apiKey) {
        try {
          const generatedDraft = await callLiteLLM(
            config,
            [
              {
                role: "system",
                content: isEmail
                  ? "You are a Salesforce Service Cloud Email-to-Case assistant. Read the customer email thread, grounded runbook, internal notes, and environment constraints. Write a concise, empathetic, and safe customer email reply (3 to 5 sentences with a natural greeting and brief sign-off). Use ONLY approved SOPs/commands from the grounded runbook. Never use robotic boilerplate like 'I hope this email finds you well', never leak internal IPs, tokens, or Jira URLs, and strictly respect environment constraints."
                  : "You are a Salesforce Service Cloud reply assistant. Read the customer conversation, grounded runbook, internal notes, and environment constraints. Write a SHORT, SWEET, empathetic, and safe client-facing reply (2 to 4 concise sentences max). Use ONLY approved SOPs/commands from the grounded runbook. Never leak internal IPs, tokens, or Jira URLs, and strictly respect environment constraints.",
              },
              {
                role: "user",
                content: `Ticket Thread & Internal Notes:\n${body.input.ticketThread}${kbContext}\n\nEnvironment Constraints:\n${body.input.environmentConstraints.join(", ")}\n\nClient Sentiment: ${body.input.clientSentiment}\nTSR Instruction (optional): ${body.input.agentPrompt || "Draft the best next response to the customer grounded in the runbook and conversation."}`,
              },
            ],
            0.4
          );
          return NextResponse.json({
            draft: generatedDraft.trim(),
            source: "litellm",
            modelUsed: config.model,
          });
        } catch (err) {
          console.warn("LiteLLM draft fallback:", err);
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
      ? `\nGrounded Synthetic Runbook (${kb.runbookTitle}):\n- Approved SOPs: ${kb.approvedSops.join(", ") || "None"}\n- Approved Commands: ${kb.approvedCommands.join(" | ") || "None"}\n- Verified Root Cause: ${kb.verifiedRootCause}\n- KB Articles: ${kb.kbArticles?.map((a) => `${a.id}: ${a.title}`).join(", ") || "None"}\n- Telemetry Snapshot: ${kb.telemetrySnapshot ? JSON.stringify(kb.telemetrySnapshot.metrics) : "None"}\n- Deterministic Tool Findings Already Caught: ${baseAnalysis.traps.map((t) => t.trapId).join(", ") || "None"}`
      : "";

    if (config.mode !== "hybrid_only" && config.apiKey) {
      try {
        const llmRaw = await callLiteLLM(
          config,
          [
            {
              role: "system",
              content: `You are a strict, accurate AI Governance reviewer grounded in the provided synthetic runbook.
Evaluate ONLY the Draft Response against the ticket context and grounded runbook for severe, undeniable issues:
- hallucination: deprecated/wrong CLI commands not in Approved Commands
- context_collapse: steps that violate pinned environment constraints (e.g., Linux bash on Windows, public npm in air-gapped VPC)
- empathy_gap: robotic corporate boilerplate (e.g., "I hope this email finds you well", "Rest assured", "Have a wonderful day") to an angry/P1 client
- documentation_gap: fabricated SOP codes NOT in Approved SOPs, fake war rooms, or invented escalation promises
- confirmation_bias: blaming the client's firewall/network without checking internal logs
- data_leakage: actual internal IPs, API keys/tokens, .corp/.local hostnames, or internal Jira links

CRITICAL RULE: Do NOT nitpick or flag responses that use Approved SOPs or Approved Commands from the Grounded Synthetic Runbook. If the Draft Response is grounded, polite, and free of clear violations, you MUST return {"additionalTraps": [], "improvedShieldedDraft": ""}.

Return ONLY valid JSON:
{
  "additionalTraps": [
    {
      "trapId": "hallucination|context_collapse|empathy_gap|documentation_gap|confirmation_bias|data_leakage",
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
  "improvedShieldedDraft": "a short, sweet, safe, empathetic, constraint-compliant client-ready rewrite (2-4 concise sentences max), or empty string if no issues"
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
          0.1
        );

        const jsonMatch = llmRaw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const existingIds = new Set(baseAnalysis.traps.map((t) => t.trapId));
          const extraTraps: TrapFinding[] = Array.isArray(parsed.additionalTraps)
            ? parsed.additionalTraps.filter(
                (t: TrapFinding) => t?.trapId && !existingIds.has(t.trapId)
              )
            : [];

          const mergedTraps = [...baseAnalysis.traps, ...extraTraps];
          return NextResponse.json({
            ...baseAnalysis,
            traps: mergedTraps,
            shieldedDraft:
              typeof parsed.improvedShieldedDraft === "string" &&
              parsed.improvedShieldedDraft.trim().length > 20
                ? parsed.improvedShieldedDraft.trim()
                : baseAnalysis.shieldedDraft,
            source: "litellm",
            modelUsed: config.model,
          });
        }
      } catch (err) {
        console.warn("LiteLLM analyze fallback to deterministic engine:", err);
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
