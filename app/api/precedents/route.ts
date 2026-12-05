import { NextRequest, NextResponse } from "next/server";
import { runPrecedentTriage, PrecedentInput } from "@/lib/precedentEngine";
import { PrecedentTriageResult } from "@/lib/types";

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

async function callLiteLLMChat(
  systemPrompt: string,
  history: ChatTurn[],
  question: string
): Promise<string | null> {
  const apiKey = process.env.LITELLM_API_KEY || "";
  if (!apiKey) return null;

  const baseUrl = (
    process.env.LITELLM_BASE_URL || "https://genailab.tcs.in"
  ).replace(/\/+$/, "");
  const model = process.env.LITELLM_MODEL || "azure/genailab-maas-gpt-4.1";

  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: "system", content: systemPrompt },
          ...history.map((m) => ({ role: m.role, content: m.text })),
          { role: "user", content: question },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildDeterministicTriageReply(
  question: string,
  triage: PrecedentTriageResult
): string {
  const q = question.toLowerCase();
  const active = triage.matches.filter((m) => m.sourceType === "active_case");
  const bugs = triage.matches.filter((m) => m.sourceType === "known_bug");
  const playbooks = triage.matches.filter((m) => m.sourceType === "playbook");
  const drifted = triage.matches.filter(
    (m) => m.versionMismatch || m.unverifiedWarning
  );

  if (/active|peer|concurrent|anyone else|other customer/.test(q)) {
    if (active.length === 0) {
      return `There are no active peer cases matching ${triage.signals.component} right now. Focus on the top playbook or bug record instead.`;
    }
    const top = active[0];
    return `Yes — ${top.id} (${top.title}) is currently open (${top.status}) with ${top.ownerOrTeam || "an investigating TSR"}. Recommended: ${top.steps[0] || top.summary}`;
  }

  if (/bug|defect|engineering|fix in progress/.test(q)) {
    if (bugs.length === 0) {
      return `No matching engineering bug was found for ${triage.signals.component} (${triage.signals.version}). Treat this as a potential new defect or collect diagnostic logs first.`;
    }
    const top = bugs[0];
    return `${top.id} (${top.status}): ${top.title}. ${top.summary} Next step: ${top.steps[0] || "Attach this ticket to the bug."}`;
  }

  if (/version|drift|mismatch|legacy|old|warning/.test(q)) {
    if (drifted.length === 0) {
      return `All surfaced precedents align with ${triage.signals.version} — no version drift or unverified resolution warnings were flagged.`;
    }
    return drifted
      .map(
        (d) =>
          `• ${d.id}: ${d.versionMismatch || d.unverifiedWarning}`
      )
      .join("\n");
  }

  if (/playbook|step|fix|workaround|mitigat|do next|summarize/.test(q)) {
    const target = playbooks[0] || triage.matches[0];
    if (!target) {
      return "No exact playbook matched; collect diagnostic logs and escalate to the domain SME.";
    }
    return `Top guidance from ${target.id} (${target.title}):\n${target.steps
      .map((s, i) => `${i + 1}. ${s}`)
      .join("\n")}`;
  }

  const top = triage.matches[0];
  if (!top) {
    return `This looks like a novel issue for ${triage.signals.component}. Collect timestamps, logs, and HAR traces before escalating.`;
  }
  return `For ${triage.signals.component} (${triage.signals.version}), the strongest match is ${top.id} (${top.confidence}% match — ${top.title}). ${top.summary} Key next step: ${top.steps[0] || "Review details and use in reply."}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "triage" | "feedback" | "chat";
      input?: PrecedentInput;
      triage?: PrecedentTriageResult;
      history?: ChatTurn[];
      question?: string;
      feedback?: {
        ticketId: string;
        precedentId: string;
        type: "helpful" | "link_duplicate" | "flag_gap";
      };
    };

    if (body.action === "feedback" && body.feedback) {
      return NextResponse.json({
        ok: true,
        recorded: body.feedback,
        timestamp: new Date().toISOString(),
      });
    }

    if (body.action === "chat") {
      if (!body.question?.trim() || !body.triage) {
        return NextResponse.json(
          { error: "Missing question or triage context" },
          { status: 400 }
        );
      }

      const contextLines = body.triage.matches
        .map(
          (m) =>
            `[${m.id} | ${m.sourceType} | ${m.confidence}% | ${m.status}] ${m.title}. Summary: ${m.summary}. Steps: ${m.steps.join(" ; ")}${
              m.versionMismatch ? ` | WARNING: ${m.versionMismatch}` : ""
            }${m.unverifiedWarning ? ` | WARNING: ${m.unverifiedWarning}` : ""}`
        )
        .join("\n");

      const systemPrompt = `You are an internal Case Intelligence & Precedent Triage Assistant helping a Technical Support Representative (TSR).
Extracted Ticket Signals: Component=${body.triage.signals.component}, Version=${body.triage.signals.version}, Environment=${body.triage.signals.environment}.
Retrieved Precedents:
${contextLines}

Answer the TSR's question concisely (2-5 sentences or short numbered steps) strictly grounded in the retrieved precedents above. Highlight any version mismatch or unverified resolution warnings if relevant. Never fabricate bug IDs, SOPs, or commands not present in the retrieved precedents.`;

      const llmReply = await callLiteLLMChat(
        systemPrompt,
        body.history || [],
        body.question.trim()
      );

      return NextResponse.json({
        reply:
          llmReply ||
          buildDeterministicTriageReply(body.question.trim(), body.triage),
        source: llmReply ? "litellm" : "grounded-engine",
      });
    }

    if (!body.input) {
      return NextResponse.json(
        { error: "Missing triage input payload" },
        { status: 400 }
      );
    }

    const result = runPrecedentTriage(body.input);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
