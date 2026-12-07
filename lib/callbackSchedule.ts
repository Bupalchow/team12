import { heuristicIntent } from "@/lib/callback/intent";
import * as ws from "@/lib/callback/workspace";
import { renderCallEmail } from "@/lib/emailTemplates";
import { APP_TZ, detectTimeZone, fmtDateTime, fmtTime, tzLabel, tzOffsetMinutes, zonedTime } from "@/lib/tz";
import { renderNoticeEmail } from "@/lib/emailTemplates";
import type { CallProposal, TimeSlot } from "@/lib/types";

/**
 * Customer asks for a call in chat/email
 *   1. propose:  parse the time (business time zone), check the TSR's calendar, suggest free slots.
 *                Nothing is booked and nothing is mailed.
 *   2. approve:  the TSR picks the requested or a suggested slot -> Calendar + Meet invite and a
 *                confirmation email to customer + TSR, CC escalation manager + analyst.
 */

export interface CallbackResult {
  requested: boolean;
  scheduled: boolean;
  pendingApproval?: boolean;
  proposal?: CallProposal;
  rescheduled?: boolean;
  previousStartISO?: string;
  startISO?: string;
  endISO?: string;
  meetLink?: string;
  quote?: string;
  emailedTo?: string[];
  cc?: string[];
  note?: string;
}

const CALL_MIN = 30;
const SLOT_MS = 30 * 60_000;

// Idempotency: the same customer message re-analysed (SSE replay, page refresh) is handled once.
// Entries expire so a customer can legitimately repeat the same words later.
const HANDLED_TTL_MS = 10 * 60_000;
const handledAt = new Map<string, number>();
const handled = {
  has(key: string): boolean {
    const t = handledAt.get(key);
    if (t === undefined) return false;
    if (Date.now() - t > HANDLED_TTL_MS) { handledAt.delete(key); return false; }
    return true;
  },
  add(key: string): void { handledAt.set(key, Date.now()); },
};

/**
 * "in 30 minutes", "in an hour", "2 PM", "at 4:30pm", "at 14:00", "tomorrow at 10am", "tomorrow", "asap".
 * Clock times are wall-clock in the business time zone (IST by default), whatever the server's zone.
 */
export function parseRequestedTime(text: string, base = new Date(), tz = APP_TZ): Date | null {
  const t = text.toLowerCase();
  let m = t.match(/\b(?:in|after)\s+(?:about\s+|around\s+)?(\d+|an?|half an)\s*(minutes?|mins?|hours?|hrs?)\b/);
  if (m) {
    const n = /^an?$/.test(m[1]) ? 1 : m[1] === "half an" ? 0.5 : parseInt(m[1], 10);
    const unit = m[2].startsWith("h") ? 60 : 1;
    return new Date(base.getTime() + n * unit * 60_000);
  }
  const tomorrow = /\b(tomorrow|tmrw|tmr)\b/.test(t);
  let h: number | null = null;
  let mi = 0;
  m = t.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s?m\b\.?/);
  if (m && parseInt(m[1], 10) >= 1 && parseInt(m[1], 10) <= 12) {
    h = (parseInt(m[1], 10) % 12) + (m[3] === "p" ? 12 : 0);
    mi = m[2] ? parseInt(m[2], 10) : 0;
  } else if ((m = t.match(/\b(?:at|around|by|@)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/))) {
    h = parseInt(m[1], 10);
    mi = parseInt(m[2], 10);
  } else if (/\bnoon\b/.test(t)) {
    h = 12;
  }
  if (h !== null && mi < 60) {
    const zone = detectTimeZone(text)?.tz ?? tz; // "2 PM EST" is 2 PM in New York, not in IST
    let d = zonedTime(base, tomorrow ? 1 : 0, h, mi, zone);
    if (!tomorrow && d <= base) d = zonedTime(base, 1, h, mi, zone);
    return d;
  }
  if (tomorrow) return zonedTime(base, 1, 10, 0, tz);
  if (/\b(asap|right now|right away|immediately|now)\b/.test(t)) return new Date(base.getTime() + 15 * 60_000);
  return null;
}

/** Fallback detection when Gemini is unavailable. */
export function detectCallbackFallback(message: string): { requested: boolean; quote: string } {
  const r = heuristicIntent(
    { messageId: "x", caseId: "x", from: "c", to: "a", dateISO: new Date().toISOString(), direction: "inbound", body: message },
    "CLIENT_REQUEST"
  );
  return { requested: r.isCallback && r.status === "NEW", quote: r.quote };
}

/** Deterministic parse wins; the model's ISO is only a fallback (it can misread the time zone). Default +30 min. */
export function resolveStart(message: string, modelISO?: string | null, base = new Date()): Date {
  let start = parseRequestedTime(message, base) ?? (modelISO ? new Date(modelISO) : null);
  if (!start || isNaN(start.getTime()) || start <= base) start = new Date(base.getTime() + 30 * 60_000);
  start = new Date(start);
  start.setSeconds(0, 0);
  return start;
}

const overlaps = (s: number, e: number, b: TimeSlot) =>
  s < new Date(b.endISO).getTime() && e > new Date(b.startISO).getTime();

/** TSR working hours in the business time zone, from TSR_SHIFT ("09:00-21:00" by default). */
export function tsrShift(): { startMin: number; endMin: number; label: string } {
  const m = (process.env.TSR_SHIFT || "09:00-21:00").trim().match(/^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/);
  const startMin = m ? Number(m[1]) * 60 + Number(m[2] || 0) : 540;
  const endMin = m ? Number(m[3]) * 60 + Number(m[4] || 0) : 1260;
  const f = (x: number) => fmtTime(zonedTime(new Date(), 0, Math.floor(x / 60) % 24, x % 60), APP_TZ, false);
  return { startMin, endMin, label: `${f(startMin)} – ${f(endMin)} ${tzLabel()}` };
}

function minuteOfDay(t: number): number {
  const local = new Date(t + tzOffsetMinutes(new Date(t)) * 60_000);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** Whether [start, start + minutes) lies inside the TSR's shift (business time zone). */
export function withinShift(start: Date, minutes = CALL_MIN, shift = tsrShift()): boolean {
  const s = minuteOfDay(start.getTime());
  return s >= shift.startMin && s + minutes <= shift.endMin;
}

/** Up to 3 free 30-minute slots inside the TSR's shift, closest to the requested time, in the future. */
export function suggestSlots(requested: Date, busy: TimeSlot[], base = new Date(), n = 3): TimeSlot[] {
  const earliest = Math.ceil((base.getTime() + 15 * 60_000) / SLOT_MS) * SLOT_MS;
  const from = Math.max(earliest, Math.floor((requested.getTime() - 6 * 3600_000) / SLOT_MS) * SLOT_MS);
  const to = requested.getTime() + 24 * 3600_000;
  const shift = tsrShift();
  const out: number[] = [];
  for (let t = from; t <= to; t += SLOT_MS) {
    if (!withinShift(new Date(t), CALL_MIN, shift)) continue;
    if (Math.abs(t - requested.getTime()) < 60_000) continue;
    if (busy.some((b) => overlaps(t, t + CALL_MIN * 60_000, b))) continue;
    out.push(t);
  }
  return out
    .sort((a, b) => Math.abs(a - requested.getTime()) - Math.abs(b - requested.getTime()))
    .slice(0, n)
    .sort((a, b) => a - b)
    .map((t) => ({ startISO: new Date(t).toISOString(), endISO: new Date(t + CALL_MIN * 60_000).toISOString() }));
}

const agentEmail = () => (ws.isValidEmail(process.env.DEFAULT_AGENT_EMAIL) ? process.env.DEFAULT_AGENT_EMAIL!.trim() : "");

interface CallRequest {
  ticketId: string;
  customerName: string;
  customerEmail?: string;
  subject: string;
  message: string;
  quote: string;
  startISO?: string | null;
  /** Meet agenda and Vector status hint for this kind of case (from the KB) */
  agenda?: string[];
  caseStatusHint?: string;
}

/** Step 1 (HITL): build an approval request for the TSR. Books nothing, sends nothing. */
export async function proposeCustomerCallback(p: CallRequest): Promise<CallbackResult> {
  const key = `propose|${p.ticketId}|${p.message}`;
  if (handled.has(key)) return { requested: true, scheduled: false, note: "already handled" };

  const now = new Date();
  const start = resolveStart(p.message, p.startISO, now);
  const end = new Date(start.getTime() + CALL_MIN * 60_000);
  const tsr = agentEmail();
  const customerEmail = ws.isValidEmail(p.customerEmail) ? p.customerEmail!.trim() : undefined;

  let tsrFree: boolean | null = null;
  let conflicts: TimeSlot[] = [];
  let busy: TimeSlot[] = [];
  let calendarNote: string | undefined;
  if (!tsr) {
    calendarNote = "DEFAULT_AGENT_EMAIL is not set, so the TSR calendar was not checked";
  } else {
    try {
      busy = await ws.busyBlocks(tsr, new Date(Math.min(start.getTime() - 6 * 3600_000, now.getTime())).toISOString(),
        new Date(start.getTime() + 24 * 3600_000).toISOString());
      conflicts = busy.filter((b) => overlaps(start.getTime(), end.getTime(), b));
      tsrFree = conflicts.length === 0;
    } catch (err) {
      calendarNote = `Could not read the TSR calendar: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  const proposal: CallProposal = {
    ticketId: p.ticketId,
    customerName: p.customerName,
    customerEmail,
    subject: p.subject,
    quote: p.quote,
    requestedStartISO: start.toISOString(),
    requestedEndISO: end.toISOString(),
    tsrEmail: tsr,
    tsrFree,
    conflicts,
    suggestedSlots: suggestSlots(start, busy, now),
    calendarNote,
    cc: ws.ccList([tsr, customerEmail ?? ""]),
    timeZone: APP_TZ,
    withinShift: withinShift(start),
    shiftLabel: tsrShift().label,
    agenda: p.agenda,
    caseStatusHint: p.caseStatusHint,
  };
  const zone = detectTimeZone(p.message);
  if (zone && zone.tz !== APP_TZ) {
    proposal.customerTimeZone = zone.tz;
    proposal.customerTzLabel = zone.label;
  }
  handled.add(key);
  return { requested: true, scheduled: false, pendingApproval: true, proposal, startISO: proposal.requestedStartISO, quote: p.quote };
}

/** Step 2 (HITL): the TSR approved a slot -> Calendar + Meet, then the confirmation email. */
export async function approveCustomerCallback(p: {
  ticketId: string;
  customerName: string;
  customerEmail?: string;
  subject: string;
  quote: string;
  startISO: string;
  approvedBy?: string;
  agenda?: string[];
  customerTimeZone?: string;
}): Promise<CallbackResult> {
  const start = new Date(p.startISO);
  if (isNaN(start.getTime())) return { requested: true, scheduled: false, note: "invalid start time" };
  start.setSeconds(0, 0);
  if (start.getTime() < Date.now() - 60_000)
    return { requested: true, scheduled: false, note: `${fmtDateTime(start)} is already in the past; pick another slot` };
  const end = new Date(start.getTime() + CALL_MIN * 60_000);

  const tsr = agentEmail();
  const customerEmail = ws.isValidEmail(p.customerEmail) ? p.customerEmail!.trim() : undefined;
  const attendees = [customerEmail, tsr].filter((x): x is string => Boolean(x));
  const ev = await ws.createMeeting({
    title: `[${p.ticketId}] Support call with ${p.customerName}`,
    description: [
      `Customer asked for a call: "${p.quote}"`,
      `Case: ${p.subject}`,
      ...(p.agenda?.length ? ["", "Agenda:", ...p.agenda.map((a) => `- ${a}`)] : []),
      "",
      `Approved by: ${p.approvedBy || tsr || "TSR"}`,
    ].join("\n"),
    startISO: start.toISOString(),
    endISO: end.toISOString(),
    attendees,
    caseId: p.ticketId,
  });

  let kind: "confirmed" | "rescheduled" = "confirmed";
  let startISO = start.toISOString();
  let endISO = end.toISOString();
  let meetLink = ev.meetLink;
  let previousStartISO: string | undefined;

  if (ev.deduped) {
    // The case already has a meeting: move it rather than create a duplicate.
    if (ev.startISO && Math.abs(new Date(ev.startISO).getTime() - start.getTime()) < 60_000) {
      return { requested: true, scheduled: true, startISO: ev.startISO, endISO: ev.endISO, meetLink: ev.meetLink, quote: p.quote,
        note: "already scheduled for that time" };
    }
    const moved = await ws.updateMeeting({
      eventId: ev.id, caseId: p.ticketId, startISO, endISO, reason: p.quote,
    });
    kind = "rescheduled";
    previousStartISO = moved.previousStartISO;
    startISO = moved.startISO;
    endISO = moved.endISO ?? endISO;
    meetLink = moved.meetLink;
  }

  const to = attendees;
  const cc = ws.ccList(to);
  if (to.length) {
    const mail = renderCallEmail({
      kind, ticketId: p.ticketId, customerName: p.customerName, subject: p.subject, quote: p.quote,
      startISO, endISO, previousStartISO, meetLink, tsrEmail: tsr || undefined,
      customerInvited: Boolean(customerEmail), cc, approvedBy: p.approvedBy || tsr || undefined,
      agenda: p.agenda, customerTimeZone: p.customerTimeZone,
    });
    await ws.sendEmail(to.join(","), mail.subject, mail.text, undefined, false, { htmlBody: mail.html });
  }
  return {
    requested: true, scheduled: true, rescheduled: kind === "rescheduled" || undefined,
    previousStartISO, startISO, endISO, meetLink, quote: p.quote, emailedTo: to, cc,
    note: [
      customerEmail ? "" : "customer has no valid email, not invited",
      tsr ? "" : "DEFAULT_AGENT_EMAIL not set",
    ].filter(Boolean).join("; ") || undefined,
  };
}

/**
 * The requested slot is outside the TSR's shift: instead of confirming an unowned slot, alert the
 * escalation manager (email + Chat, CC analyst) to hand the call to an on-shift regional engineer.
 */
export async function reassignCustomerCallback(p: {
  ticketId: string;
  customerName: string;
  subject: string;
  quote: string;
  requestedStartISO: string;
  customerTimeZone?: string;
  shiftLabel?: string;
  agenda?: string[];
}): Promise<{ reassigned: boolean; notified: string[]; cc: string[]; note?: string }> {
  const manager = ws.isValidEmail(process.env.MANAGER_EMAIL) ? process.env.MANAGER_EMAIL!.trim() : "";
  const custZone = p.customerTimeZone;
  const when = custZone
    ? `${fmtDateTime(p.requestedStartISO, custZone)} (${fmtDateTime(p.requestedStartISO)})`
    : fmtDateTime(p.requestedStartISO);
  const subject = `[${p.ticketId}] Regional reassignment needed: customer call at ${custZone ? fmtTime(p.requestedStartISO, custZone) : fmtTime(p.requestedStartISO)}`;
  const body = [
    `${p.customerName} asked for a live call on ${p.ticketId} (${p.subject}).`,
    `"${p.quote}"`,
    ``,
    `Requested: ${when}`,
    `This is outside the assigned TSR's shift (${p.shiftLabel || tsrShift().label}), so the slot was NOT confirmed.`,
    `Action: assign an on-shift Storage engineer in the customer's region to host the call, then confirm the invite.`,
    ...(p.agenda?.length ? [``, `Agenda:`, ...p.agenda.map((a) => `- ${a}`)] : []),
  ].join("\n");
  const notified: string[] = [];
  if (manager) {
    await ws.sendEmail(manager, subject, body, undefined, false, { htmlBody: renderNoticeEmail(subject, body) });
    notified.push(manager);
  }
  await ws.sendChat("manager", subject, body);
  return {
    reassigned: true,
    notified,
    cc: ws.ccList([manager]),
    note: manager ? undefined : "MANAGER_EMAIL not set: alert sent to Chat and CC list only",
  };
}

/** Propose + approve in one go (no human in the loop). Kept for scripted flows and tests. */
export async function scheduleCustomerCallback(p: CallRequest): Promise<CallbackResult> {
  const key = `auto|${p.ticketId}|${p.message}`;
  if (handled.has(key)) return { requested: true, scheduled: false, note: "already handled" };
  const r = await approveCustomerCallback({ ...p, startISO: resolveStart(p.message, p.startISO).toISOString() });
  if (r.scheduled) handled.add(key);
  return r;
}
