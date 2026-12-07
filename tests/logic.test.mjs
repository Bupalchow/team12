import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { policy, intent, schedule, msg, istHM } from "./helpers.mjs";

describe("SLA policy / deadline inference", () => {
  const t0 = new Date("2026-12-06T10:00:00Z");

  test("an explicit future time wins and is explained", () => {
    const d = policy.decideDeadline("P2", t0, "2026-12-06T15:00:00Z", "at 3 pm");
    assert.equal(d.deadlineISO, "2026-12-06T15:00:00.000Z");
    assert.match(d.reason, /Explicit commitment/);
  });

  test("ambiguous wording falls back to the severity SLA", () => {
    for (const [sev, hours] of [["P1", 1], ["P2", 4], ["P3", 24]]) {
      const d = policy.decideDeadline(sev, t0, null, "soon");
      assert.equal(new Date(d.deadlineISO).getTime(), t0.getTime() + hours * 3600e3, sev);
      assert.match(d.reason, new RegExp(sev + " SLA policy"));
    }
  });

  test("a time in the past is treated as ambiguous, not an instant breach", () => {
    const d = policy.decideDeadline("P2", t0, "2026-12-06T08:00:00Z", "at 8 am");
    assert.ok(new Date(d.deadlineISO) > t0);
  });

  test("escalation fires before the deadline by the severity buffer", () => {
    const d = policy.decideDeadline("P2", t0, "2026-12-06T15:00:00Z", "3pm");
    assert.equal(new Date(d.deadlineISO) - new Date(d.escalateAtISO), 30 * 60e3);
  });

  test("escalation is never earlier than 5 minutes after the message", () => {
    const d = policy.decideDeadline("P1", t0, "2026-12-06T10:10:00Z", "10:10");
    assert.ok(new Date(d.escalateAtISO) - t0 >= 5 * 60e3);
  });
});

describe("parseRequestedTime", () => {
  const base = new Date("2026-12-06T10:00:00+05:30"); // 10:00 IST
  const at = (text) => schedule.parseRequestedTime(text, base);
  const minsAfter = (d) => Math.round((d - base) / 60000);

  test("relative minutes and hours", () => {
    assert.equal(minsAfter(at("can we talk in 30 minutes")), 30);
    assert.equal(minsAfter(at("in 90 mins please")), 90);
    assert.equal(minsAfter(at("call me in an hour")), 60);
    assert.equal(minsAfter(at("in 2 hours")), 120);
    assert.equal(minsAfter(at("in half an hour")), 30);
  });

  test("clock times resolve in IST even though the server runs in UTC", () => {
    assert.equal(process.env.TZ, "UTC");
    assert.equal(at("lets meet at 1pm").toISOString(), "2026-12-06T07:30:00.000Z"); // 13:00 IST
    assert.equal(istHM(at("call at 4:30 pm")), "16:30");
    assert.equal(istHM(at("at 12am")), "00:00");
    assert.equal(istHM(at("at 12pm")), "12:00");
  });

  test("regression: 'schedule at 2 PM' is 14:00 IST, not 19:00/19:30", () => {
    const d = at("Please schedule at 2 PM");
    assert.equal(istHM(d), "14:00");
    assert.equal(d.toISOString(), "2026-12-06T08:30:00.000Z");
  });

  test("clock times without 'at' and other spellings", () => {
    for (const [text, hm] of [
      ["can we connect 2 PM", "14:00"],
      ["2pm works for me", "14:00"],
      ["how about 2.30 p.m.?", "14:30"],
      ["call me @ 11am", "11:00"],
      ["let's do 14:00", null],
      ["let's do it at 14:00", "14:00"],
      ["around noon", "12:00"],
    ]) {
      const d = at(text);
      if (hm === null) assert.equal(d, null, text);
      else assert.equal(istHM(d), hm, text);
    }
  });

  test("a clock time already past today rolls to tomorrow", () => {
    assert.equal(at("at 9am").toISOString(), "2026-12-07T03:30:00.000Z"); // Dec 7, 09:00 IST
  });

  test("'tomorrow at 10am' is next day 10:00 IST; bare 'tomorrow' defaults to 10:00", () => {
    assert.equal(at("tomorrow at 10am works").toISOString(), "2026-12-07T04:30:00.000Z");
    assert.equal(at("can we talk tomorrow?").toISOString(), "2026-12-07T04:30:00.000Z");
    assert.equal(istHM(at("tomorrow 4pm")), "16:00");
  });

  test("IST date rollover: 11:30 PM IST is already the next UTC day", () => {
    const late = new Date("2026-12-06T23:00:00+05:30");
    assert.equal(schedule.parseRequestedTime("at 11:30 pm", late).toISOString(), "2026-12-06T18:00:00.000Z");
    assert.equal(schedule.parseRequestedTime("at 9 am", late).toISOString(), "2026-12-07T03:30:00.000Z");
  });

  test("urgency words map to a short lead time", () => {
    assert.equal(minsAfter(at("jump on a meet asap")), 15);
  });

  test("text without a time returns null", () => {
    assert.equal(at("email is fine"), null);
    assert.equal(at("later this week"), null);
  });
});

describe("rule-based intent (no Gemini key)", () => {
  const classify = async (direction, body) => {
    const r = await intent.detectIntent(msg("CASE-X", direction, body));
    return { status: r.isCallback ? r.status : "NONE", r };
  };

  const cases = [
    ["inbound", "Can someone jump on a quick Google Meet today to walk through this error?", "NEW"],
    ["inbound", "Can we discuss live?", "NEW"],
    ["inbound", "Let's hop on a quick Meet", "NEW"],
    ["inbound", "Please call me when you get a chance, this is urgent", "NEW"],
    ["inbound", "Could we do a screen share to look at this together?", "NEW"],
    ["inbound", "Can we connect in meet?", "NEW"],
    ["outbound", "Let me review the logs and give you a call around 3:00 PM.", "NEW"],
    ["outbound", "I will ring you in 30 minutes.", "NEW"],
    ["outbound", "I'll set up a huddle with you shortly.", "NEW"],
    // rhetorical / technical uses must NOT trigger
    ["outbound", "I'll call it a day and pick this up tomorrow.", "NONE"],
    ["inbound", "The API call is timing out with a 504.", "NONE"],
    ["outbound", "We are on-call this weekend if anything breaks.", "NONE"],
    ["inbound", "Thanks, the fix worked!", "NONE"],
    ["outbound", "Please check the call stack in the attached log.", "NONE"],
    ["inbound", "Our callback function returns 500 on upload.", "NONE"],
    ["inbound", "Can you send me the logs by email?", "NONE"],
    // state changes
    ["inbound", "Actually, email works better, no need for a Meet call.", "CANCEL"],
    ["inbound", "Never mind the call, I figured it out. We can just email.", "CANCEL"],
    ["outbound", "Can we push the call to tomorrow? I'm stuck on another incident.", "DEFER"],
    ["inbound", "Let's reschedule the meeting to next week.", "DEFER"],
    ["inbound", "Still waiting for that call. This is unacceptable!", "FOLLOWUP"],
    ["inbound", "Any update? You said you'd call me an hour ago.", "FOLLOWUP"],
  ];
  for (const [direction, body, expected] of cases) {
    test(`${expected}: "${body.slice(0, 55)}"`, async () => {
      const { status } = await classify(direction, body);
      assert.equal(status, expected);
    });
  }

  test("direction follows the sender", async () => {
    assert.equal((await classify("inbound", "Can we hop on a Meet?")).r.direction, "CLIENT_REQUEST");
    assert.equal((await classify("outbound", "I'll hop on a Meet with you at 3 pm.")).r.direction, "AGENT_PROMISE");
  });

  test("an explicit clock time is extracted", async () => {
    const { r } = await classify("outbound", "I will give you a call at 3:30 pm today.");
    assert.ok(r.deadlineISO);
    assert.equal(istHM(r.deadlineISO), "15:30");
  });

  test("angry wording is flagged", async () => {
    assert.equal((await classify("inbound", "Still waiting for that call. This is unacceptable!")).r.angry, true);
  });

  test("the verbatim quote comes from the message", async () => {
    const body = "Thanks for the update. Let's hop on a quick Meet.";
    const { r } = await classify("inbound", body);
    assert.ok(body.includes(r.quote.replace(/\.$/, "")), r.quote);
  });

  test("callback fallback detector: false positives and misses", () => {
    for (const t of ["I'll call it a day", "the API call failed", "my callback function crashes", "we are on-call"])
      assert.equal(schedule.detectCallbackFallback(t).requested, false, t);
    for (const t of ["Can we connect in meet?", "lets meet at 1pm", "please call me", "can we hop on a call in 30 minutes"])
      assert.equal(schedule.detectCallbackFallback(t).requested, true, t);
  });
});
