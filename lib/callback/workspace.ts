import { CalendarEvent, OutboxItem, Slot } from "./types";
import { nextId, now, state } from "./store";
import { renderNoticeEmail } from "@/lib/emailTemplates";

/**
 * Workspace gateway. If APPS_SCRIPT_URL + APPS_SCRIPT_TOKEN are set, calls the Apps Script
 * web app (Gmail/Calendar/Meet/Chat/Sheets). Otherwise runs an in-memory mock so the full
 * lifecycle is demoable. Every outbound action is also mirrored into the local outbox for the UI.
 */
const URL_ = () => process.env.APPS_SCRIPT_URL || "";
const TOKEN = () => process.env.APPS_SCRIPT_TOKEN || "";
export const isLive = () => Boolean(URL_() && TOKEN() && process.env.WORKSPACE_MODE !== "mock");

async function call<T>(action: string, params: unknown): Promise<T> {
  const res = await fetch(URL_(), {
    method: "POST",
    headers: { "Content-Type": "text/plain" }, // avoids CORS preflight semantics on Apps Script
    body: JSON.stringify({ token: TOKEN(), action, params }),
    redirect: "follow",
    signal: AbortSignal.timeout(25000),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`AppsScript ${action}: ${j.error}`);
  return j.data as T;
}

export function pushOutbox(item: Omit<OutboxItem, "id" | "ts">): void {
  state().outbox.unshift({ id: nextId("out"), ts: now().toISOString(), ...item });
}

export async function findMeeting(p: {
  attendees: string[]; caseId: string; windowStartISO: string; windowEndISO: string;
}): Promise<CalendarEvent | null> {
  if (isLive()) {
    const r = await call<{ found: boolean; event?: Record<string, unknown> }>("findMeeting", p);
    if (!r.found || !r.event) return null;
    const e = r.event;
    return {
      id: String(e.id), title: String(e.title), startISO: String(e.startISO), endISO: String(e.endISO),
      attendees: (e.attendees as string[]) ?? [], meetLink: String(e.meetLink ?? ""),
      matchReason: String(e.matchReason ?? ""), createdAtISO: now().toISOString(),
    };
  }
  const ws = new Date(p.windowStartISO).getTime();
  const we = new Date(p.windowEndISO).getTime();
  const want = p.attendees.map((a) => a.toLowerCase());
  for (const ev of state().calendar) {
    const t = new Date(ev.startISO).getTime();
    if (t < ws || t > we || !ev.meetLink) continue;
    const have = ev.attendees.map((a) => a.toLowerCase());
    const byAttendees = want.every((w) => have.includes(w));
    const byCase = ev.title.toUpperCase().includes(p.caseId.toUpperCase());
    if (byAttendees || byCase)
      return { ...ev, matchReason: byAttendees ? "attendees match" : "case id in title" };
  }
  return null;
}

const EMAIL_RE = /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/;
export const isValidEmail = (x?: string | null): x is string => Boolean(x && EMAIL_RE.test(x.trim()));

/** NOTIFY_CC_EMAILS (comma separated): copied on every meeting and every email. */
export function ccList(exclude: string[] = []): string[] {
  const skip = new Set(exclude.map((x) => x.trim().toLowerCase()));
  const out: string[] = [];
  for (const raw of (process.env.NOTIFY_CC_EMAILS || "").split(",")) {
    const e = raw.trim().toLowerCase();
    if (isValidEmail(e) && !skip.has(e) && !out.includes(e)) out.push(e);
  }
  return out;
}

/** Busy blocks on one person's calendar in [fromISO, toISO]. Throws if the calendar is not readable. */
export async function busyBlocks(email: string, fromISO: string, toISO: string): Promise<Slot[]> {
  const key = email.trim().toLowerCase();
  if (isLive()) {
    const r = await call<{ busy?: Record<string, Slot[]>; errors?: Record<string, string[]> }>("freeBusy", {
      emails: [key], startISO: fromISO, endISO: toISO,
    });
    if (r.errors?.[key]) throw new Error(`calendar of ${key} not visible (${r.errors[key].join(", ")})`);
    return r.busy?.[key] ?? [];
  }
  const from = new Date(fromISO).getTime(), to = new Date(toISO).getTime();
  return state().calendar
    .filter((e) => e.attendees.some((a) => a.toLowerCase() === key))
    .filter((e) => new Date(e.startISO).getTime() < to && new Date(e.endISO).getTime() > from)
    .map((e) => ({ startISO: e.startISO, endISO: e.endISO }));
}

export async function freeBusySlots(emails: string[], from: Date): Promise<Slot[]> {
  if (isLive()) {
    const end = new Date(from.getTime() + 24 * 3600_000).toISOString();
    const r = await call<{ proposedSlots: Slot[] }>("freeBusy", { emails, startISO: from.toISOString(), endISO: end });
    return r.proposedSlots ?? [];
  }
  const slots: Slot[] = [];
  const t = new Date(from);
  t.setMinutes(t.getMinutes() < 30 ? 30 : 60, 0, 0);
  for (let i = 0; i < 3; i++) {
    const s = new Date(t.getTime() + i * 3600_000);
    slots.push({ startISO: s.toISOString(), endISO: new Date(s.getTime() + 1800_000).toISOString() });
  }
  return slots;
}

export async function createMeeting(p: {
  title: string; description: string; startISO: string; endISO: string; attendees: string[]; caseId: string;
}): Promise<CalendarEvent> {
  // Every meeting also invites the escalation manager + analyst.
  const lower = p.attendees.map((a) => a.toLowerCase());
  p = { ...p, attendees: [...p.attendees, ...ccList(lower)] };
  if (isLive()) {
    const r = await call<{ eventId: string; meetLink: string; deduped?: boolean; startISO?: string; endISO?: string }>("createMeeting", p);
    return { id: r.eventId, title: p.title, startISO: r.startISO ?? p.startISO, endISO: r.endISO ?? p.endISO,
      attendees: p.attendees, meetLink: r.meetLink, deduped: Boolean(r.deduped), createdAtISO: now().toISOString() };
  }
  // mirror Apps Script: one meeting per case id
  const dup = state().calendar.find((e) => e.title.toUpperCase().includes(p.caseId.toUpperCase()));
  if (dup) return { ...dup, deduped: true };
  const id = nextId("evt");
  const ev: CalendarEvent = {
    id, title: p.title, startISO: p.startISO, endISO: p.endISO, attendees: p.attendees,
    meetLink: `https://meet.google.com/mock-${id}`, createdAtISO: now().toISOString(),
  };
  state().calendar.push(ev);
  return ev;
}

export interface Rescheduled {
  eventId: string; meetLink: string; previousStartISO?: string; startISO: string; endISO: string;
}

/** Moves an existing meeting (keeps the Meet link, notifies attendees). */
export async function updateMeeting(p: {
  eventId?: string; caseId: string; startISO: string; endISO: string; reason?: string;
}): Promise<Rescheduled> {
  if (isLive()) {
    const r = await call<Rescheduled>("updateMeeting", p);
    pushOutbox({ channel: "calendar", title: `Meeting moved: ${p.caseId}`, body: `${r.previousStartISO ?? "?"} -> ${r.startISO}` });
    return r;
  }
  const ev = state().calendar.find((e) => e.id === p.eventId) ??
    state().calendar.find((e) => e.title.toUpperCase().includes(p.caseId.toUpperCase()));
  if (!ev) throw new Error(`no meeting found for ${p.caseId}`);
  const previousStartISO = ev.startISO;
  ev.startISO = p.startISO; ev.endISO = p.endISO;
  pushOutbox({ channel: "calendar", title: `Meeting moved: ${p.caseId}`, body: `${previousStartISO} -> ${p.startISO}` });
  return { eventId: ev.id, meetLink: ev.meetLink, previousStartISO, startISO: p.startISO, endISO: p.endISO };
}

/** Simulates an agent creating an event manually in Google Calendar (mock mode only). */
export function mockManualEvent(p: { title: string; startISO: string; endISO: string; attendees: string[] }): CalendarEvent {
  const id = nextId("evt");
  const ev: CalendarEvent = { ...p, id, meetLink: `https://meet.google.com/manual-${id}`, createdAtISO: now().toISOString() };
  state().calendar.push(ev);
  return ev;
}

function failed(title: string, err: unknown, alertId?: string) {
  pushOutbox({ channel: "calendar", title: "DELIVERY FAILED: " + title, body: err instanceof Error ? err.message : String(err), alertId });
}

/** Notification failures are recorded, never thrown: they must not block detection or escalation. */
export async function sendChat(target: "agent" | "manager", title: string, text: string, alertId?: string, card?: unknown) {
  pushOutbox({ channel: target === "agent" ? "chat-agent" : "chat-manager", title, body: text, alertId });
  if (!isLive()) return;
  try {
    if (card && target === "agent") await call("sendAgentCard", { alert: card });
    else if (card) {
      const mgr = (card as { managerEmail?: string }).managerEmail ?? "";
      await call("sendManagerBrief", { brief: { ...(card as object), cc: ccList([mgr]).join(",") } }); // also emails the manager
    }
    else await call("sendChatText", { webhook: target, text });
  } catch (err) {
    failed(title, err, alertId);
    if (!card) return;
    // Card failed: fall back to plain text so the message still arrives.
    try {
      await call("sendChatText", { webhook: target, text: title + "\n" + text });
      if (target === "manager") {
        const to = (card as { managerEmail?: string }).managerEmail;
        if (to) {
          const cc = ccList([to]).join(",");
          await call("sendEmail", { to, subject: title, body: text, htmlBody: renderNoticeEmail(title, text), ...(cc ? { cc } : {}) });
        }
      }
    } catch (err2) {
      failed(title + " (text fallback)", err2, alertId);
    }
  }
}

/**
 * Every email gets an HTML body (branded template unless one is given) and CCs the
 * escalation manager + analyst from NOTIFY_CC_EMAILS (minus anyone already in "to").
 */
export async function sendEmail(
  to: string, subject: string, body: string, alertId?: string, skipLive = false, opts: { htmlBody?: string } = {}
) {
  const toList = to.split(",").map((x) => x.trim().toLowerCase());
  const cc = ccList(toList).join(",");
  pushOutbox({ channel: "gmail", title: `To ${to}${cc ? ` (cc ${cc})` : ""}: ${subject}`, body, alertId });
  if (!isLive() || skipLive) return;
  try {
    await call("sendEmail", { to, subject, body, htmlBody: opts.htmlBody ?? renderNoticeEmail(subject, body), ...(cc ? { cc } : {}) });
  } catch (err) {
    failed(`email to ${to}`, err, alertId);
  }
}

export async function audit(alertId: string, caseId: string, event: string, actor: string, detail: string) {
  if (isLive()) await call("appendAudit", { alertId, caseId, event, actor, detail }).catch(() => {});
}

export async function mirrorLedger(alert: unknown) {
  if (isLive()) await call("upsertLedgerRow", { alert }).catch(() => {});
}
