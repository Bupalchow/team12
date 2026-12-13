import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { store, engine, workspace, msg, AGENT, CLIENT, hoursFromNow, openAlerts, alertsFor, istHM } from "./helpers.mjs";

const chan = (c) => store.state().outbox.filter((o) => o.channel === c);
const book = (title, startH, attendees = [AGENT, CLIENT], meetLink) => {
  const ev = workspace.mockManualEvent({ title, startISO: hoursFromNow(startH), endISO: hoursFromNow(startH + 0.5), attendees });
  if (meetLink !== undefined) ev.meetLink = meetLink;
  return ev;
};

beforeEach(() => store.resetAll());

describe("Stage 1: detect and alert", () => {
  test("an agent promise raises one alert with quote, deadline, slots and a Chat card", async () => {
    const r = await engine.ingestMessage(msg("CASE-1", "outbound", "Let me gather the logs and hop on a Google Meet call with you before 11:59 pm today."));
    assert.equal(r.alert.status, "ALERTED");
    assert.equal(r.alert.direction, "AGENT_PROMISE");
    assert.ok(r.alert.quote.includes("Google Meet"));
    assert.equal(r.alert.slots.length, 3);
    assert.equal(chan("chat-agent").length, 1);
    assert.match(chan("chat-agent")[0].body, /Deadline/);
  });

  test("a client request is a CLIENT_REQUEST alert", async () => {
    const r = await engine.ingestMessage(msg("CASE-2", "inbound", "Can someone jump on a quick Google Meet today?"));
    assert.equal(r.alert.direction, "CLIENT_REQUEST");
  });

  test("rhetorical and technical uses of 'call' create no alert", async () => {
    for (const t of ["I'll call it a day and pick this up tomorrow.", "The API call returns 429.", "Check the call stack in the log."])
      await engine.ingestMessage(msg("CASE-3", "outbound", t));
    assert.equal(alertsFor("CASE-3").length, 0);
  });

  test("the same message delivered twice is processed once", async () => {
    const m = msg("CASE-4", "outbound", "I'll hop on a Meet with you before 11:59 pm.");
    await engine.ingestMessage(m);
    const r2 = await engine.ingestMessage(m);
    assert.equal(alertsFor("CASE-4").length, 1);
    assert.match(r2.result, /duplicate/);
  });

  test("a second mention on the same case does not open a second alert", async () => {
    await engine.ingestMessage(msg("CASE-5", "inbound", "Can we hop on a Meet?"));
    await engine.ingestMessage(msg("CASE-5", "inbound", "Can we do a call please?"));
    assert.equal(openAlerts("CASE-5").length, 1);
  });

  test("a meeting that already exists means no alert is sent", async () => {
    book("[CASE-6] call", 1);
    const r = await engine.ingestMessage(msg("CASE-6", "outbound", "I'll hop on a Google Meet with you at 5 pm."));
    assert.equal(r.alert.status, "RESOLVED");
    assert.equal(chan("chat-agent").length, 0);
  });

  test("every transition is audited", async () => {
    const a = (await engine.ingestMessage(msg("CASE-7", "inbound", "Can we hop on a Meet?"))).alert;
    await engine.approve(a.id);
    const events = a.audit.map((e) => e.event);
    assert.ok(events.includes("detected"));
    assert.ok(events.some((e) => e.includes("RESOLVED")));
  });
});

describe("Human-in-the-loop approval", () => {
  test("approve creates one event with a Meet link and resolves", async () => {
    const a = (await engine.ingestMessage(msg("CASE-10", "inbound", "Can we hop on a Meet?"))).alert;
    await engine.approve(a.id);
    assert.equal(a.status, "RESOLVED");
    assert.ok(a.meetLink);
    assert.ok(a.eventId);
    assert.equal(store.state().calendar.length, 1);
  });

  test("approving twice does not create a second event", async () => {
    const a = (await engine.ingestMessage(msg("CASE-11", "inbound", "Can we hop on a Meet?"))).alert;
    await engine.approve(a.id);
    await engine.approve(a.id);
    assert.equal(store.state().calendar.length, 1);
  });

  test("approving a dismissed alert is a no-op", async () => {
    const a = (await engine.ingestMessage(msg("CASE-12", "inbound", "Can we hop on a Meet?"))).alert;
    engine.dismiss(a.id);
    await engine.approve(a.id);
    assert.equal(a.status, "CANCELLED");
    assert.equal(store.state().calendar.length, 0);
  });

  test("approving an unknown alert returns null", async () => {
    assert.equal(await engine.approve("ALR-nope"), null);
  });
});

describe("Stage 2: auto-resolve (out-of-band scheduling)", () => {
  const raise = (c) => engine.ingestMessage(msg(c, "inbound", "Can we hop on a Meet to go through this?")).then((r) => r.alert);

  test("manual event with both attendees resolves the alert", async () => {
    const a = await raise("CASE-20");
    book("Quick sync", 1);
    await engine.tick();
    assert.equal(a.status, "RESOLVED");
    assert.match(a.resolvedBy, /attendees match/);
  });

  test("manual event with the case id in the title resolves it", async () => {
    const a = await raise("CASE-21");
    book("[CASE-21] debugging", 2, ["other@x.com"]);
    await engine.tick();
    assert.equal(a.status, "RESOLVED");
  });

  test("an unrelated event does NOT resolve it", async () => {
    const a = await raise("CASE-22");
    book("Team standup", 1, ["x@y.com", "z@y.com"]);
    await engine.tick();
    assert.equal(a.status, "ALERTED");
  });

  test("an event without a Meet link does NOT resolve it", async () => {
    const a = await raise("CASE-23");
    book("[CASE-23] call", 1, [AGENT, CLIENT], "");
    await engine.tick();
    assert.equal(a.status, "ALERTED");
  });

  test("a matching event far outside the window does NOT resolve it", async () => {
    const a = await raise("CASE-24");
    book("[CASE-24] call", 240);
    await engine.tick();
    assert.equal(a.status, "ALERTED");
  });

  test("an already-escalated alert is still auto-resolved by a later event", async () => {
    const a = (await engine.ingestMessage(msg("CASE-25", "outbound", "I'll call you soon.", "P1"))).alert;
    store.advanceClock(60);
    await engine.tick();
    assert.equal(a.status, "ESCALATED");
    book("[CASE-25] call", 1);
    await engine.tick();
    assert.equal(a.status, "RESOLVED");
  });
});

describe("Stage 3: SLA escalation", () => {
  const promise = (c, sev) => engine.ingestMessage(msg(c, "outbound", "I'll call you soon.", sev)).then((r) => r.alert);

  test("P1 escalates by about 45 minutes, not before 40", async () => {
    const a = await promise("CASE-30", "P1");
    store.advanceClock(40);
    await engine.tick();
    assert.equal(a.status, "ALERTED");
    store.advanceClock(15);
    await engine.tick();
    assert.equal(a.status, "ESCALATED");
  });

  test("P2 escalates after ~3.5h, not at 3h", async () => {
    const a = await promise("CASE-31", "P2");
    store.advanceClock(180);
    await engine.tick();
    assert.equal(a.status, "ALERTED");
    store.advanceClock(40);
    await engine.tick();
    assert.equal(a.status, "ESCALATED");
  });

  test("P3 is still open at 10h", async () => {
    const a = await promise("CASE-32", "P3");
    store.advanceClock(600);
    await engine.tick();
    assert.equal(a.status, "ALERTED");
  });

  test("the manager brief goes out by Chat AND Gmail with the key sections", async () => {
    await promise("CASE-33", "P1");
    store.advanceClock(60);
    await engine.tick();
    assert.equal(chan("chat-manager").length, 1);
    assert.equal(chan("gmail").length, 1);
    for (const k of ["Reason", "Deadline", "Agent availability", "Recommended"])
      assert.ok(chan("chat-manager")[0].body.includes(k), k);
    assert.match(chan("gmail")[0].title, /manager@support.example.com/);
  });

  test("escalating twice does not send the brief twice", async () => {
    await promise("CASE-34", "P1");
    store.advanceClock(60);
    await engine.tick();
    store.advanceClock(60);
    await engine.tick();
    assert.equal(chan("chat-manager").length, 1);
  });

  test("two cases stay independent", async () => {
    const a = await promise("CASE-35", "P1");
    store.advanceClock(30);
    const b = await promise("CASE-36", "P1");
    store.advanceClock(25);
    await engine.tick();
    assert.equal(a.status, "ESCALATED");
    assert.equal(b.status, "ALERTED");
  });
});

describe("Deferred, declined and repeat requests", () => {
  test("a cancel closes the alert and it never escalates", async () => {
    const a = (await engine.ingestMessage(msg("CASE-40", "outbound", "I'll call you at 11:59 pm."))).alert;
    await engine.ingestMessage(msg("CASE-40", "inbound", "Actually, email works better. No need for a Meet."));
    store.advanceClock(360);
    await engine.tick();
    assert.equal(a.status, "CANCELLED");
  });

  test("a deferral snoozes and moves the deadline later", async () => {
    const a = (await engine.ingestMessage(msg("CASE-41", "outbound", "I'll call you in 30 minutes."))).alert;
    const before = a.deadlineISO;
    await engine.ingestMessage(msg("CASE-41", "outbound", "Can we push the call to tomorrow? Stuck on another incident."));
    assert.equal(a.status, "SNOOZED");
    assert.ok(a.deadlineISO > before);
  });

  test("an angry chase while an alert is open escalates immediately", async () => {
    const a = (await engine.ingestMessage(msg("CASE-42", "outbound", "I'll call you at 11:59 pm tonight."))).alert;
    await engine.ingestMessage(msg("CASE-42", "inbound", "Still waiting for that call. This is unacceptable!"));
    assert.equal(a.status, "ESCALATED");
  });

  test("a chase with no tracked alert creates one and escalates", async () => {
    const r = await engine.ingestMessage(msg("CASE-43", "inbound", "Still waiting for that call, this is ridiculous!"));
    assert.equal(r.alert.status, "ESCALATED");
  });

  test("conflicting times from client and agent still yield a single alert", async () => {
    await engine.ingestMessage(msg("CASE-44", "inbound", "Can we hop on a Meet at 2 pm?"));
    await engine.ingestMessage(msg("CASE-44", "outbound", "I can call you at 4 pm instead."));
    assert.equal(openAlerts("CASE-44").length, 1);
  });

  test("promise, cancel, promise again opens a fresh second alert", async () => {
    await engine.ingestMessage(msg("CASE-45", "outbound", "I'll call you at 11:59 pm."));
    await engine.ingestMessage(msg("CASE-45", "inbound", "No need for a call, email is fine."));
    await engine.ingestMessage(msg("CASE-45", "outbound", "On second thought, let me hop on a Meet with you at 11:30 pm."));
    assert.deepEqual(alertsFor("CASE-45").map((a) => a.status).sort(), ["ALERTED", "CANCELLED"]);
  });

  test("'email isn't working, call me instead' is a real request", async () => {
    const r = await engine.ingestMessage(msg("CASE-46", "inbound", "Email isn't working for this, please call me instead."));
    assert.equal(r.alert.status, "ALERTED");
  });
});

describe("Booked calls: reschedule and missed-call escalation", () => {
  const booked = async (c) => {
    const a = (await engine.ingestMessage(msg(c, "inbound", "Can we hop on a Meet?"))).alert;
    await engine.approve(a.id);
    return a;
  };

  test("client chases while the call is still upcoming: no escalation, agent is nudged", async () => {
    const a = await booked("CASE-50");
    const r = await engine.ingestMessage(msg("CASE-50", "inbound", "Still waiting for that call. This is unacceptable!"));
    assert.match(r.result, /upcoming/);
    assert.equal(alertsFor("CASE-50").length, 1);
    assert.equal(a.status, "RESOLVED");
    assert.ok(chan("chat-agent").some((o) => o.title.includes("Client chased")));
    assert.equal(chan("chat-manager").length, 0);
  });

  test("client chases after the booked time passed: new alert escalated to the manager", async () => {
    const a = await booked("CASE-51");
    store.advanceClock(180);
    const r = await engine.ingestMessage(msg("CASE-51", "inbound", "Nobody joined the call and I am still waiting, this is unacceptable!"));
    assert.equal(r.alert.status, "ESCALATED");
    assert.notEqual(r.alert.id, a.id);
    assert.equal(chan("chat-manager").length, 1);
    assert.equal(chan("gmail").length, 1);
  });

  test("client asks to move a booked call: same event, same Meet link, agent mailed", async () => {
    await booked("CASE-52");
    const ev = store.state().calendar[0];
    const before = ev.startISO;
    const link = ev.meetLink;
    const r = await engine.ingestMessage(msg("CASE-52", "inbound", "Can we reschedule the call to tomorrow at 5pm?"));
    assert.match(r.result, /rescheduled/);
    assert.equal(store.state().calendar.length, 1);
    assert.notEqual(ev.startISO, before);
    assert.equal(ev.meetLink, link);
    assert.equal(istHM(ev.startISO), "17:00");
    assert.ok(chan("gmail").some((o) => o.title.includes("rescheduled")));
  });

  test("agent postpones a booked call: moved to tomorrow 10:00", async () => {
    await booked("CASE-53");
    await engine.ingestMessage(msg("CASE-53", "outbound", "I need to push our call to tomorrow, sorry."));
    const d = store.state().calendar[0].startISO;
    assert.equal(istHM(d), "10:00");
    assert.ok(new Date(d) > store.now());
  });

  test("a reschedule request with no booking and no alert is ignored safely", async () => {
    const r = await engine.ingestMessage(msg("CASE-54", "inbound", "Can we reschedule the meeting to next week?"));
    assert.equal(store.state().calendar.length, 0);
    assert.doesNotMatch(r.result, /error/i);
  });
});
