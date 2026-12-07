import { detectIntent } from "./intent";
import { decideDeadline } from "./policy";
import { advanceClock, nextId, now, state } from "./store";
import * as ws from "./workspace";
import { parseRequestedTime } from "@/lib/callbackSchedule";
import { fmtDateTime, zonedTime } from "@/lib/tz";
import { Alert, AlertStatus, InboundMessage, OPEN_STATUSES, Sev } from "./types";

const MANAGER = () => process.env.MANAGER_EMAIL || "manager@support.example.com";
const DEFAULT_AGENT = () => process.env.DEFAULT_AGENT_EMAIL || "agent@support.example.com";

function log(a: Alert, event: string, actor: string, detail: string) {
  const ts = now().toISOString();
  a.audit.push({ ts, event, actor, detail });
  a.updatedAt = ts;
  void ws.audit(a.id, a.caseId, event, actor, detail);
}

function setStatus(a: Alert, s: AlertStatus, actor: string, detail: string) {
  const prev = a.status;
  a.status = s;
  log(a, `${prev} → ${s}`, actor, detail);
  void ws.mirrorLedger(a);
}

export const openAlertFor = (caseId: string) =>
  state().alerts.find((a) => a.caseId === caseId && OPEN_STATUSES.includes(a.status));

const fmt = (iso: string) => fmtDateTime(iso);

/** Stage 1: detect, verify against calendar, alert. Also handles cancel/defer/follow-up. */
export async function ingestMessage(msg: InboundMessage): Promise<{ result: string; alert?: Alert }> {
  const s = state();
  if (s.processed.includes(msg.messageId)) return { result: "duplicate (idempotent skip)" };
  s.processed.push(msg.messageId);

  const intent = await detectIntent(msg);
  const sev: Sev = msg.severity ?? "P2";
  const open = openAlertFor(msg.caseId);
  const t = new Date(msg.dateISO);

  if (!intent.isCallback || intent.status === "NONE" || intent.confidence < 0.5)
    return { result: `no callback intent (${intent.reasoning})` };

  if (intent.status === "CANCEL") {
    if (!open) return { result: "cancel with no open alert" };
    setStatus(open, "CANCELLED", "gemini", `Mutual agreement supersedes call: "${intent.quote}"`);
    return { result: "alert cancelled", alert: open };
  }

  if (intent.status === "DEFER") {
    if (!open) return rescheduleBooked(msg, intent.quote, intent.deadlineISO);
    let deferTo = intent.deadlineISO;
    if (!deferTo) {
      const txt = msg.body.toLowerCase();
      if (/\btomorrow\b/.test(txt)) deferTo = zonedTime(t, 1, 10, 0).toISOString();
      else if (/\bnext week\b/.test(txt)) deferTo = zonedTime(t, 7, 10, 0).toISOString();
    }
    const d = decideDeadline(open.severity, t, deferTo, intent.deadlineText ?? "later");
    open.deadlineISO = d.deadlineISO; open.escalateAtISO = d.escalateAtISO; open.deadlineReason = d.reason;
    setStatus(open, "SNOOZED", "gemini", `Postponed: "${intent.quote}". New deadline ${fmt(d.deadlineISO)}`);
    return { result: "alert snoozed", alert: open };
  }

  if (intent.status === "FOLLOWUP" || (open && intent.angry)) {
    let a = open;
    if (!a) {
      const booked = await checkBookedMeeting(msg, intent.quote);
      if (booked) return booked;
      const created = await createAlert(msg, { ...intent, status: "NEW", direction: "CLIENT_REQUEST" }, sev, t, false);
      a = created.alert;
      if (!a) return { result: created.result };
    }
    await escalate(a, intent.angry ? "Angry/repeat client follow-up" : "Client chased an unfulfilled call");
    return { result: "escalated immediately", alert: a };
  }

  if (open) {
    log(open, "duplicate-mention", "system", `Another mention in ${msg.messageId}; alert already open.`);
    return { result: "alert already open", alert: open };
  }
  return createAlert(msg, intent, sev, t, true);
}

async function createAlert(
  msg: InboundMessage,
  intent: Awaited<ReturnType<typeof detectIntent>>,
  sev: Sev,
  t: Date,
  notify: boolean,
  skipExisting = false
): Promise<{ result: string; alert?: Alert }> {
  const d = decideDeadline(sev, t, intent.deadlineISO, intent.deadlineText);
  const agentEmail = msg.agentEmail || (msg.direction === "outbound" ? msg.from : DEFAULT_AGENT());
  const clientEmail = msg.clientEmail || (msg.direction === "inbound" ? msg.from : msg.to);

  // Verify & reconcile: never alert when a valid Meet already exists.
  const existing = skipExisting ? null : await ws.findMeeting({
    attendees: [agentEmail, clientEmail], caseId: msg.caseId,
    windowStartISO: t.toISOString(),
    windowEndISO: new Date(new Date(d.deadlineISO).getTime() + 24 * 3600_000).toISOString(),
  });
  const a: Alert = {
    id: nextId("ALR"), caseId: msg.caseId, severity: sev, direction: intent.direction,
    status: "ALERTED", quote: intent.quote, subject: msg.subject ?? msg.caseId,
    deadlineISO: d.deadlineISO, deadlineReason: d.reason, escalateAtISO: d.escalateAtISO,
    confidence: intent.confidence, intentSource: intent.source, agentEmail, clientEmail,
    sourceMessageId: msg.messageId, slots: [], createdAt: now().toISOString(),
    updatedAt: now().toISOString(), audit: [],
  };
  state().alerts.unshift(a);
  log(a, "detected", intent.source, `${intent.direction}: "${intent.quote}" (conf ${intent.confidence}). ${intent.reasoning}`);

  if (existing) {
    a.meetLink = existing.meetLink;
    a.eventId = existing.id;
    a.resolvedBy = `existing-event (${existing.matchReason})`;
    setStatus(a, "RESOLVED", "calendar", `Meeting already scheduled at ${fmt(existing.startISO)}; no alert sent.`);
    return { result: "meeting already exists; resolved without alerting", alert: a };
  }
  if (!notify) return { result: "created", alert: a };

  a.slots = await ws.freeBusySlots([agentEmail, clientEmail], t);
  log(a, "availability", "calendar", `${a.slots.length} common free slot(s) proposed.`);
  await ws.sendChat(
    "agent",
    `📞 Callback ${intent.direction === "AGENT_PROMISE" ? "promised" : "requested"} — ${a.caseId} (${sev})`,
    `"${a.quote}"\nDeadline: ${fmt(a.deadlineISO)} — ${a.deadlineReason}\nProposed: ${a.slots.map((x) => fmt(x.startISO)).join(" · ")}`,
    a.id,
    ws.isLive()
      ? { alertId: a.id, caseId: a.caseId, severity: a.severity, direction: a.direction, quote: a.quote,
          deadlineISO: a.deadlineISO, reasoning: a.deadlineReason, proposedSlots: a.slots }
      : undefined
  );
  void ws.mirrorLedger(a);
  return { result: "alert sent to agent", alert: a };
}

/** HITL approve: create Calendar + Meet and mark scheduled. */
export async function approve(alertId: string, slotIndex = 0, actor = "agent"): Promise<Alert | null> {
  const a = state().alerts.find((x) => x.id === alertId);
  if (!a || !OPEN_STATUSES.includes(a.status)) return a ?? null;
  const slot = a.slots[slotIndex] ?? a.slots[0] ?? {
    startISO: now().toISOString(), endISO: new Date(now().getTime() + 1800_000).toISOString(),
  };
  const ev = await ws.createMeeting({
    title: `[${a.caseId}] Support call`, description: `Callback for ${a.subject}\n> ${a.quote}`,
    startISO: slot.startISO, endISO: slot.endISO, attendees: [a.agentEmail, a.clientEmail], caseId: a.caseId,
  });
  a.meetLink = ev.meetLink; a.eventId = ev.id; a.resolvedBy = `${actor} via assistant`;
  ws.pushOutbox({ channel: "calendar", title: `Invite sent: ${ev.title}`, body: `${fmt(ev.startISO)} · ${ev.meetLink}`, alertId: a.id });
  setStatus(a, "RESOLVED", actor, `Approved. Calendar + Meet created for ${fmt(ev.startISO)}.`);
  return a;
}

export function dismiss(alertId: string, actor = "agent"): Alert | null {
  const a = state().alerts.find((x) => x.id === alertId);
  if (!a || !OPEN_STATUSES.includes(a.status)) return a ?? null;
  setStatus(a, "CANCELLED", actor, "Dismissed by agent.");
  return a;
}

const latestBooked = (caseId: string) =>
  state().alerts.find((a) => a.caseId === caseId && a.status === "RESOLVED" && a.eventId);

/** Client/agent asks to move a call that is already booked: move the Calendar event and tell the agent. */
async function rescheduleBooked(msg: InboundMessage, quote: string, modelISO: string | null): Promise<{ result: string; alert?: Alert }> {
  const a = latestBooked(msg.caseId);
  if (!a) return { result: "defer with no open alert or booked meeting" };
  const base = new Date(msg.dateISO);
  let to = parseRequestedTime(msg.body, base) ?? (modelISO ? new Date(modelISO) : null);
  if (!to || isNaN(to.getTime()) || to <= base) {
    to = zonedTime(base, 1, 10, 0);
  }
  const end = new Date(to.getTime() + 30 * 60_000);
  try {
    const moved = await ws.updateMeeting({ eventId: a.eventId, caseId: a.caseId, startISO: to.toISOString(), endISO: end.toISOString(), reason: quote });
    a.deadlineISO = moved.startISO;
    log(a, "rescheduled", "reconciler", `Meeting moved ${fmt(moved.previousStartISO ?? a.createdAt)} -> ${fmt(moved.startISO)} after: "${quote}"`);
    void ws.mirrorLedger(a);
    const body = [
      `${a.caseId}: the call was rescheduled.`,
      `Request: "${quote}"`,
      `Was: ${moved.previousStartISO ? fmt(moved.previousStartISO) : "unknown"}`,
      `Now: ${fmt(moved.startISO)}`,
      `Meet (unchanged): ${moved.meetLink}`,
      `Attendees were sent an updated invite.`,
    ].join("\n");
    await ws.sendChat("agent", `Call rescheduled: ${a.caseId}`, body);
    await ws.sendEmail(a.agentEmail, `[${a.caseId}] Call rescheduled to ${fmt(moved.startISO)}`, body, a.id);
    return { result: "booked meeting rescheduled", alert: a };
  } catch (e) {
    log(a, "reschedule-failed", "reconciler", e instanceof Error ? e.message : "error");
    return { result: "reschedule failed", alert: a };
  }
}

/**
 * Client chases but a call is already booked. Upcoming meeting -> reassure the agent, no escalation.
 * Meeting time already passed (nobody connected) -> new alert, escalate to the manager.
 */
async function checkBookedMeeting(msg: InboundMessage, quote: string): Promise<{ result: string; alert?: Alert } | null> {
  const prev = latestBooked(msg.caseId);
  if (!prev) return null;
  const nowD = now();
  const ev = await ws.findMeeting({
    attendees: [prev.agentEmail, prev.clientEmail], caseId: prev.caseId,
    windowStartISO: new Date(nowD.getTime() - 30 * 24 * 3600_000).toISOString(),
    windowEndISO: new Date(nowD.getTime() + 30 * 24 * 3600_000).toISOString(),
  });
  if (!ev) return null;
  const start = new Date(ev.startISO);
  const graceMin = 15;
  if (start.getTime() + graceMin * 60_000 > nowD.getTime()) {
    log(prev, "client-chased", "system", `Client chased ("${quote}") but the call is booked for ${fmt(ev.startISO)}; no escalation.`);
    await ws.sendChat("agent", `Client chased: ${prev.caseId}`, `"${quote}"
Call is booked for ${fmt(ev.startISO)} (${ev.meetLink}). Consider a quick holding reply.`, prev.id);
    return { result: "client chased; call already booked, upcoming", alert: prev };
  }
  const created = await createAlert(
    { ...msg, severity: prev.severity },
    { isCallback: true, status: "NEW", direction: "CLIENT_REQUEST", quote, deadlineText: null, deadlineISO: null, angry: true, confidence: 0.9, reasoning: "Scheduled call time passed and client is chasing.", source: "heuristic" },
    prev.severity, nowD, false, true
  );
  if (created.alert) await escalate(created.alert, `Booked call at ${fmt(ev.startISO)} passed without resolution and the client is chasing`);
  return { result: "booked call missed; escalated", alert: created.alert };
}

/** Stage 2: auto-resolve when a matching calendar event exists, even if created out of band. */
export async function reconcile(): Promise<number> {
  let n = 0;
  for (const a of state().alerts.filter((x) => OPEN_STATUSES.includes(x.status))) {
    const ev = await ws.findMeeting({
      attendees: [a.agentEmail, a.clientEmail], caseId: a.caseId, windowStartISO: a.createdAt,
      windowEndISO: new Date(new Date(a.deadlineISO).getTime() + 24 * 3600_000).toISOString(),
    });
    if (ev) {
      a.meetLink = ev.meetLink; a.eventId = ev.id; a.resolvedBy = `calendar match (${ev.matchReason})`;
      setStatus(a, "RESOLVED", "reconciler", `Matched event "${ev.title}" at ${fmt(ev.startISO)}; closed automatically.`);
      n++;
    }
  }
  return n;
}

/** Stage 3: SLA guardrail. */
export async function escalateDue(): Promise<number> {
  let n = 0;
  const t = now().getTime();
  for (const a of state().alerts.filter((x) => (x.status === "ALERTED" || x.status === "SNOOZED"))) {
    if (t >= new Date(a.escalateAtISO).getTime()) {
      await escalate(a, `Unscheduled past SLA (deadline ${fmt(a.deadlineISO)})`);
      n++;
    }
  }
  return n;
}

async function escalate(a: Alert, reason: string) {
  if (a.status === "ESCALATED" || !OPEN_STATUSES.includes(a.status)) return;
  a.escalatedReason = reason;
  const overdue = Math.max(0, Math.round((now().getTime() - new Date(a.deadlineISO).getTime()) / 60000));
  const slots = a.slots.length ? a.slots : await ws.freeBusySlots([a.agentEmail], now());
  const body = [
    `ESCALATION — ${a.caseId} (${a.severity})`,
    `Reason: ${reason}`,
    `Commitment (${a.direction === "AGENT_PROMISE" ? "agent promise" : "client request"}): "${a.quote}"`,
    `Deadline: ${fmt(a.deadlineISO)}${overdue ? ` — ${overdue}m overdue` : " — not yet passed"}`,
    `Assigned agent: ${a.agentEmail} · Client: ${a.clientEmail}`,
    `Agent availability: ${slots.map((x) => fmt(x.startISO)).join(" · ") || "unknown"}`,
    `Recommended: (1) call the client now, (2) reassign to an available engineer, (3) send a holding email.`,
    `Deadline reasoning: ${a.deadlineReason}`,
  ].join("\n");
  setStatus(a, "ESCALATED", "escalator", reason);
  await ws.sendChat("manager", `🚨 Escalation: ${a.caseId}`, body, a.id, ws.isLive()
    ? { alertId: a.id, caseId: a.caseId, agentEmail: a.agentEmail, clientEmail: a.clientEmail, quote: a.quote,
        deadlineISO: a.deadlineISO, minutesOverdue: overdue, summary: body, managerEmail: MANAGER(),
        agentAvailability: slots.map((x) => fmt(x.startISO)).join(" · "),
        reassignmentOptions: [{ label: "Call client now (agent)", email: a.agentEmail }] }
    : undefined);
  // Live mode: sendManagerBrief already emails the manager; mock mode mirrors the Gmail leg in the outbox.
  await ws.sendEmail(MANAGER(), `[ESCALATION] ${a.caseId} unscheduled callback`, body, a.id, ws.isLive());
}

/** One scheduler tick: ingest new messages, reconcile calendar, enforce SLAs. */
export async function tick(newMessages: InboundMessage[] = []) {
  const results: string[] = [];
  for (const m of newMessages) results.push((await ingestMessage(m)).result);
  const resolved = await reconcile();
  const escalated = await escalateDue();
  return { ingested: results, resolved, escalated };
}

export { advanceClock };
