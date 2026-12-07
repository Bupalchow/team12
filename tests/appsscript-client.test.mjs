// Tests the Apps Script HTTP client with a stubbed fetch: request shape, response mapping and the
// rule that a failing Chat/Gmail delivery must never break detection or escalation.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { store, engine, workspace, schedule, msg, CC } from "./helpers.mjs";

const realFetch = globalThis.fetch;
let calls;
let handler;

function goLive() {
  process.env.APPS_SCRIPT_URL = "https://script.example.test/exec";
  process.env.APPS_SCRIPT_TOKEN = "unit-test-token";
  delete process.env.WORKSPACE_MODE;
  calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, ...body });
    const out = handler(body);
    return { json: async () => out };
  };
}
function goMock() {
  process.env.WORKSPACE_MODE = "mock";
  delete process.env.APPS_SCRIPT_URL;
  delete process.env.APPS_SCRIPT_TOKEN;
  globalThis.fetch = realFetch;
}

beforeEach(() => {
  store.resetAll();
  handler = () => ({ ok: true, data: {} });
  goLive();
});
afterEach(goMock);

describe("request and response mapping", () => {
  test("isLive needs both URL and token and respects the mock override", () => {
    assert.equal(workspace.isLive(), true);
    process.env.WORKSPACE_MODE = "mock";
    assert.equal(workspace.isLive(), false);
  });

  test("every call carries the token, action and params", async () => {
    handler = () => ({ ok: true, data: { found: false, event: null } });
    await workspace.findMeeting({ attendees: ["a@x.com"], caseId: "CASE-1", windowStartISO: "2026-12-06T00:00:00Z", windowEndISO: "2026-12-07T00:00:00Z" });
    assert.equal(calls[0].token, "unit-test-token");
    assert.equal(calls[0].action, "findMeeting");
    assert.equal(calls[0].params.caseId, "CASE-1");
  });

  test("freeBusy maps proposedSlots", async () => {
    const slot = { startISO: "2026-12-06T10:00:00Z", endISO: "2026-12-06T10:30:00Z" };
    handler = () => ({ ok: true, data: { busy: {}, proposedSlots: [slot] } });
    assert.deepEqual(await workspace.freeBusySlots(["a@x.com"], new Date()), [slot]);
  });

  test("createMeeting maps id, link and the deduped flag", async () => {
    handler = () => ({ ok: true, data: { eventId: "ev1", meetLink: "https://meet.google.com/abc", deduped: true, startISO: "2026-12-06T10:00:00Z", endISO: "2026-12-06T10:30:00Z" } });
    const ev = await workspace.createMeeting({ title: "t", description: "d", startISO: "x", endISO: "y", attendees: [], caseId: "CASE-1" });
    assert.equal(ev.id, "ev1");
    assert.equal(ev.deduped, true);
    assert.equal(ev.startISO, "2026-12-06T10:00:00Z");
  });

  test("an Apps Script error becomes a thrown Error naming the action", async () => {
    handler = () => ({ ok: false, error: "boom" });
    await assert.rejects(() => workspace.createMeeting({ title: "t", description: "d", startISO: "x", endISO: "y", attendees: [], caseId: "C" }), /createMeeting: boom/);
  });

  test("chat scheduling reschedules via updateMeeting when the case already has a meeting", async () => {
    const old = new Date(Date.now() + 30 * 60e3).toISOString();
    handler = (b) => {
      if (b.action === "createMeeting") return { ok: true, data: { eventId: "ev9", meetLink: "https://meet.google.com/zzz", deduped: true, startISO: old, endISO: old } };
      if (b.action === "updateMeeting") return { ok: true, data: { eventId: "ev9", meetLink: "https://meet.google.com/zzz", previousStartISO: old, startISO: b.params.startISO, endISO: b.params.endISO, updated: true } };
      return { ok: true, data: { sent: true } };
    };
    const r = await schedule.scheduleCustomerCallback({ ticketId: "INC-L", customerName: "p", subject: "s", message: "make it in 3 hours", quote: "q" });
    assert.equal(r.rescheduled, true);
    const upd = calls.find((c) => c.action === "updateMeeting");
    assert.equal(upd.params.eventId, "ev9");
    const mail = calls.find((c) => c.action === "sendEmail");
    assert.match(mail.params.subject, /moved to/);
    assert.equal(mail.params.cc, CC.join(","));
    assert.match(mail.params.htmlBody, /Join Google Meet/);
  });

  test("createMeeting sends the CC list as attendees", async () => {
    handler = () => ({ ok: true, data: { eventId: "e", meetLink: "https://meet.google.com/q" } });
    await workspace.createMeeting({ title: "t", description: "d", startISO: "x", endISO: "y", attendees: ["c@x.com"], caseId: "C" });
    assert.deepEqual(calls[0].params.attendees, ["c@x.com", ...CC]);
  });

  test("every email carries an HTML body and the CC list", async () => {
    handler = () => ({ ok: true, data: { sent: true } });
    await workspace.sendEmail("a@x.com", "Escalation: CASE-1", "line one\n\nhttps://meet.google.com/z");
    const p = calls[0].params;
    assert.equal(p.cc, CC.join(","));
    assert.match(p.htmlBody, /<!DOCTYPE html>/);
    assert.match(p.htmlBody, /<a href="https:\/\/meet\.google\.com\/z"/);
  });

  test("busyBlocks maps freeBusy for the TSR and surfaces calendar errors", async () => {
    const b = { startISO: "2026-12-06T08:00:00Z", endISO: "2026-12-06T09:00:00Z" };
    handler = () => ({ ok: true, data: { busy: { "tsr@x.com": [b] }, proposedSlots: [] } });
    assert.deepEqual(await workspace.busyBlocks("TSR@x.com", "a", "b"), [b]);
    assert.deepEqual(calls[0].params.emails, ["tsr@x.com"]);
    handler = () => ({ ok: true, data: { busy: {}, errors: { "tsr@x.com": ["notFound"] } } });
    await assert.rejects(() => workspace.busyBlocks("tsr@x.com", "a", "b"), /not visible \(notFound\)/);
  });

  test("an unreadable TSR calendar still yields a proposal (tsrFree = null)", async () => {
    handler = () => ({ ok: true, data: { busy: {}, errors: { "agent@support.example.com": ["notFound"] } } });
    const r = await schedule.proposeCustomerCallback({ ticketId: "INC-U1", customerName: "p", subject: "s", message: "call in 1 hour", quote: "q" });
    assert.equal(r.proposal.tsrFree, null);
    assert.match(r.proposal.calendarNote, /notFound/);
  });

  test("a busy TSR (live freeBusy) is reported as a conflict", async () => {
    const start = new Date(Date.now() + 60 * 60e3);
    start.setSeconds(0, 0);
    const b = { startISO: new Date(start.getTime() - 15 * 60e3).toISOString(), endISO: new Date(start.getTime() + 45 * 60e3).toISOString() };
    handler = () => ({ ok: true, data: { busy: { "agent@support.example.com": [b] } } });
    const r = await schedule.proposeCustomerCallback({ ticketId: "INC-U2", customerName: "p", subject: "s", message: "call in 1 hour", quote: "q" });
    assert.equal(r.proposal.tsrFree, false);
    assert.deepEqual(r.proposal.conflicts, [b]);
    assert.ok(r.proposal.suggestedSlots.every((s) => new Date(s.startISO) >= new Date(b.endISO) || new Date(s.endISO) <= new Date(b.startISO)));
  });

  test("the manager brief carries the CC list for the Apps Script email", async () => {
    handler = () => ({ ok: true, data: { found: false, event: null, proposedSlots: [], posted: true } });
    await engine.ingestMessage(msg("CASE-CC", "outbound", "I'll give you a call soon.", "P1"));
    store.advanceClock(60);
    await engine.tick();
    assert.equal(calls.find((c) => c.action === "sendManagerBrief").params.brief.cc, CC.join(","));
  });
});

describe("delivery failures never block the pipeline", () => {
  const failChat = (b) =>
    ["sendAgentCard", "sendManagerBrief"].includes(b.action)
      ? { ok: false, error: "NEXT_APP_URL not set" }
      : { ok: true, data: { found: false, event: null, proposedSlots: [], sent: true, posted: true } };

  test("a failing agent card still creates the alert and records the failure", async () => {
    handler = failChat;
    const r = await engine.ingestMessage(msg("CASE-F1", "outbound", "I'll give you a call soon.", "P1"));
    assert.equal(r.alert.status, "ALERTED");
    assert.ok(store.state().outbox.some((o) => o.title.startsWith("DELIVERY FAILED")));
  });

  test("a failing manager brief still escalates and falls back to text chat plus email", async () => {
    handler = failChat;
    await engine.ingestMessage(msg("CASE-F2", "outbound", "I'll give you a call soon.", "P1"));
    store.advanceClock(60);
    await engine.tick();
    assert.equal(store.state().alerts[0].status, "ESCALATED");
    const actions = calls.map((c) => c.action);
    assert.ok(actions.includes("sendManagerBrief"));
    assert.ok(actions.includes("sendChatText"), "text fallback to Chat");
    const mail = calls.find((c) => c.action === "sendEmail");
    assert.ok(mail, "email fallback to the manager");
    assert.equal(mail.params.to, "manager@support.example.com");
  });

  test("a failing email never throws", async () => {
    handler = () => ({ ok: false, error: "quota" });
    await assert.doesNotReject(() => workspace.sendEmail("a@x.com", "s", "b"));
    assert.ok(store.state().outbox.some((o) => o.title.startsWith("DELIVERY FAILED")));
  });

  test("in live mode the manager email is not sent twice when the brief succeeds", async () => {
    handler = () => ({ ok: true, data: { found: false, event: null, proposedSlots: [], posted: true, chat: {}, email: {} } });
    await engine.ingestMessage(msg("CASE-F3", "outbound", "I'll give you a call soon.", "P1"));
    store.advanceClock(60);
    await engine.tick();
    assert.equal(calls.filter((c) => c.action === "sendEmail").length, 0);
    assert.equal(calls.filter((c) => c.action === "sendManagerBrief").length, 1);
  });

  test("the agent card payload matches the Apps Script contract", async () => {
    handler = () => ({ ok: true, data: { found: false, event: null, proposedSlots: [{ startISO: "2026-12-06T10:00:00Z", endISO: "2026-12-06T10:30:00Z" }], posted: true } });
    await engine.ingestMessage(msg("CASE-F4", "inbound", "Can we hop on a Meet?"));
    const card = calls.find((c) => c.action === "sendAgentCard").params.alert;
    for (const k of ["alertId", "caseId", "severity", "direction", "quote", "deadlineISO", "reasoning", "proposedSlots"])
      assert.ok(k in card, k);
  });

  test("the manager brief payload matches the Apps Script contract", async () => {
    handler = () => ({ ok: true, data: { found: false, event: null, proposedSlots: [], posted: true } });
    await engine.ingestMessage(msg("CASE-F5", "outbound", "I'll give you a call soon.", "P1"));
    store.advanceClock(60);
    await engine.tick();
    const brief = calls.find((c) => c.action === "sendManagerBrief").params.brief;
    for (const k of ["alertId", "caseId", "agentEmail", "clientEmail", "quote", "deadlineISO", "minutesOverdue", "agentAvailability", "reassignmentOptions", "managerEmail"])
      assert.ok(k in brief, k);
  });
});
