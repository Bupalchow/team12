import { callGemini, resolveGeminiConfig } from "@/lib/gemini";
import { Direction, InboundMessage, IntentResult } from "./types";
import { APP_TZ, isoWithOffset, zonedTime } from "@/lib/tz";

const SYSTEM = `You are the intent engine of a support "Call Me Alert Assistant".
Read ONE email/case-note message and decide whether it creates, cancels, defers, or chases a live call (Google Meet / phone / huddle).
Return ONLY JSON:
{"isCallback":bool,"status":"NEW|CANCEL|DEFER|FOLLOWUP|NONE","quote":"exact sentence from the message","deadlineText":string|null,"deadlineISO":string|null,"angry":bool,"confidence":0-1,"reasoning":"one sentence"}
Rules:
- NEW: client asks for a call/Meet/live discussion (any wording, e.g. "hop on a quick Meet", "can we discuss live?") OR agent promises to call/join a meeting.
- Rhetorical or idiomatic uses are NOT callbacks ("I'll call it a day", "API call", "on-call", "call stack") -> status NONE.
- CANCEL: someone withdraws or declines a call ("email works better", "no need for a Meet", "never mind the call, we can just email"). Always isCallback=true, status CANCEL, even when the call itself is only referred to as "the call".
- For CANCEL, DEFER and FOLLOWUP always set isCallback=true.
- DEFER: call is postponed ("let's do it tomorrow"); put the new time in deadlineISO if stated.
- FOLLOWUP: client chases an unfulfilled call ("still waiting for that call"); angry=true if frustrated/hostile.
- deadlineISO: resolve relative times against the message timestamp (ISO 8601 with offset). null if vague ("soon", "later this week").
- quote must be copied verbatim.`;

export async function detectIntent(msg: InboundMessage): Promise<IntentResult> {
  const direction: Direction =
    msg.direction === "outbound" ? "AGENT_PROMISE" : "CLIENT_REQUEST";
  const cfg = resolveGeminiConfig();
  if (cfg.apiKey) {
    try {
      const raw = await callGemini(
        cfg,
        [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: `Sender role: ${msg.direction === "outbound" ? "SUPPORT AGENT" : "CLIENT"}\nMessage timestamp: ${isoWithOffset(new Date(msg.dateISO))} (${APP_TZ}; clock times in the message are in this zone, return deadlineISO with this offset)\nSubject: ${msg.subject ?? ""}\n---\n${msg.body}`,
          },
        ],
        { temperature: 0, jsonMode: true }
      );
      const j = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, ""));
      return {
        isCallback: Boolean(j.isCallback) && j.status !== "NONE",
        status: ["NEW", "CANCEL", "DEFER", "FOLLOWUP", "NONE"].includes(j.status)
          ? j.status
          : "NONE",
        direction,
        quote: String(j.quote || "").slice(0, 400),
        deadlineText: j.deadlineText ?? null,
        deadlineISO: j.deadlineISO ?? null,
        angry: Boolean(j.angry),
        confidence: Math.max(0, Math.min(1, Number(j.confidence) || 0.5)),
        reasoning: String(j.reasoning || ""),
        source: "gemini",
      };
    } catch {
      // fall through to heuristic so the pipeline never blocks on the model
    }
  }
  return heuristicIntent(msg, direction);
}

const IDIOM = /call (it )?a day|call it quits|on[- ]call|api call|function call|call stack|callback function|phone number/gi;
const CALL = /\b(call|ring|phone|hop on|jump on|google meet|meet\b|meeting|huddle|walk (me|us) through|discuss live|talk live|sync live|screen ?share)/i;
const CANCEL = /(email works better|no need for (a |the )?(call|meet)|don'?t need (a |the )?(call|meet)|skip the (call|meet)|just email)/i;
const DEFER = /(tomorrow|postpone|push (it )?(to|back)|next week|reschedule)/i;
const FOLLOW = /(still waiting|any update|haven'?t (heard|received)|following up|where is (my|the) call|you (said|promised))/i;
const ANGRY = /(unacceptable|ridiculous|furious|angry|frustrated|escalat|third time|still waiting|worst)/i;

function firstSentence(text: string, re: RegExp): string {
  const parts = text.split(/(?<=[.!?])\s+|\n+/);
  return (parts.find((p) => re.test(p)) ?? text).trim().slice(0, 400);
}

function parseTime(body: string, base: Date): { text: string; iso: string } | null {
  const m = body.match(/\b(?:by|before|at|around|until)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!m) return null;
  let h = parseInt(m[1], 10) % 12;
  if (/pm/i.test(m[3])) h += 12;
  const mi = m[2] ? parseInt(m[2], 10) : 0;
  let d = zonedTime(base, 0, h, mi); // business time zone (IST), not the server's
  if (d <= base) d = zonedTime(base, 1, h, mi);
  return { text: m[0], iso: d.toISOString() };
}

export function heuristicIntent(msg: InboundMessage, direction: Direction): IntentResult {
  const body = msg.body;
  const base = new Date(msg.dateISO);
  const none = (why: string): IntentResult => ({
    isCallback: false, status: "NONE", direction, quote: "", deadlineText: null,
    deadlineISO: null, angry: false, confidence: 0.6, reasoning: why, source: "heuristic",
  });
  const angry = ANGRY.test(body);
  if (CANCEL.test(body))
    return { ...none("Both sides moved to email."), isCallback: true, status: "CANCEL",
      quote: firstSentence(body, CANCEL), confidence: 0.8 };
  if (FOLLOW.test(body) && msg.direction === "inbound")
    return { ...none("Client is chasing an unfulfilled call."), isCallback: true, status: "FOLLOWUP",
      quote: firstSentence(body, FOLLOW), angry, confidence: 0.8 };
  const stripped = body.replace(IDIOM, "");
  if (!CALL.test(stripped)) return none("No callback language.");
  if (DEFER.test(body) && CALL.test(stripped))
    return { ...none("Call postponed."), isCallback: true, status: "DEFER",
      quote: firstSentence(body, DEFER), confidence: 0.65 };
  const t = parseTime(body, base);
  return {
    isCallback: true, status: "NEW", direction,
    quote: firstSentence(stripped, CALL),
    deadlineText: t?.text ?? null, deadlineISO: t?.iso ?? null,
    angry, confidence: 0.7,
    reasoning: "Rule-based match (no Gemini key or model unavailable).",
    source: "heuristic",
  };
}
