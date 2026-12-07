// Customer chat -> TSR approval (human in the loop) -> Calendar + Meet + confirmation email.
// The process runs in UTC (see helpers) so every time assertion proves IST handling.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { store, schedule, workspace, templates, istHM, AGENT, CC } from "./helpers.mjs";

let seq = 0;
const req = (message, extra = {}) => ({
  ticketId: "INC-" + ++seq, customerName: "pavan", subject: "storage upgrade", message, quote: message, startISO: null, ...extra,
});
const minutesAhead = (iso) => Math.round((new Date(iso) - Date.now()) / 60000);
const mails = () => store.state().outbox.filter((o) => o.channel === "gmail");
/** Put a busy block on the TSR's calendar (mock), e.g. an existing meeting. */
const busy = (startISO, minutes = 60) =>
  workspace.mockManualEvent({
    title: "Internal sync", startISO, endISO: new Date(new Date(startISO).getTime() + minutes * 60e3).toISOString(), attendees: [AGENT],
  });
/** Next occurrence of HH:MM IST that is at least 2h away, so it is always in the future. */
function nextIst(h, m = 0) {
  const t = new Date();
  for (let day = 0; day < 3; day++) {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(t.getTime() + day * 864e5));
    const d = new Date(`${p}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`);
    if (d - t > 2 * 3600e3) return d;
  }
}
const hm12 = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

beforeEach(() => store.resetAll());

describe("step 1: a customer request becomes a proposal, nothing is booked or mailed", () => {
  test("proposal carries the requested IST time and the CC list", async () => {
    const r = await schedule.proposeCustomerCallback(req("can we talk in 30 minutes", { customerEmail: "pavan@cust.com" }));
    assert.equal(r.pendingApproval, true);
    assert.equal(r.scheduled, false);
    assert.ok(Math.abs(minutesAhead(r.proposal.requestedStartISO) - 30) <= 1);
    assert.equal(new Date(r.proposal.requestedEndISO) - new Date(r.proposal.requestedStartISO), 30 * 60e3);
    assert.deepEqual(r.proposal.cc, CC);
    assert.equal(r.proposal.tsrEmail, AGENT);
    assert.equal(r.proposal.timeZone, "Asia/Kolkata");
    assert.equal(store.state().calendar.length, 0, "no meeting before approval");
    assert.equal(mails().length, 0, "no email before approval");
  });

  test("regression: 'schedule at 2 PM' proposes 14:00 IST", async () => {
    const r = await schedule.proposeCustomerCallback(req("Please schedule at 2 PM"));
    assert.equal(istHM(r.proposal.requestedStartISO), "14:00");
  });

  test("the model's UTC-misread time is ignored when the text has a clock time", async () => {
    const h = 15;
    const wrong = new Date(nextIst(h).getTime() + 5.5 * 3600e3).toISOString(); // "3pm" read as 15:00Z
    const r = await schedule.proposeCustomerCallback(req(`lets meet at ${hm12(h)}`, { startISO: wrong }));
    assert.equal(istHM(r.proposal.requestedStartISO), "15:00");
  });

  test("TSR free at the requested time -> tsrFree true, no conflicts", async () => {
    const r = await schedule.proposeCustomerCallback(req("call me in 2 hours"));
    assert.equal(r.proposal.tsrFree, true);
    assert.deepEqual(r.proposal.conflicts, []);
  });

  test("TSR busy -> conflict listed and 3 free suggestions near the requested time", async () => {
    const at = nextIst(14);
    busy(new Date(at.getTime() - 30 * 60e3).toISOString(), 90); // 13:30-15:00 IST
    const r = await schedule.proposeCustomerCallback(req("can we meet at 2 pm"));
    const p = r.proposal;
    assert.equal(p.tsrFree, false);
    assert.equal(p.conflicts.length, 1);
    assert.equal(p.suggestedSlots.length, 3);
    for (const s of p.suggestedSlots) {
      const st = new Date(s.startISO).getTime();
      assert.ok(st >= at.getTime() + 60 * 60e3 || st + 30 * 60e3 <= at.getTime() - 30 * 60e3, `suggestion ${istHM(s.startISO)} overlaps the busy block`);
      assert.ok(Math.abs(st - at.getTime()) <= 4 * 3600e3, "suggestions stay close to the requested time");
    }
    assert.ok(p.suggestedSlots.some((s) => istHM(s.startISO) === "15:00"), "first free slot after the conflict is offered");
  });

  test("suggestions never fall in the past or outside 08:00-21:00 IST", () => {
    const now = new Date("2026-12-06T19:50:00+05:30");
    const s = schedule.suggestSlots(new Date("2026-12-06T20:30:00+05:30"), [], now);
    for (const x of s) {
      assert.ok(new Date(x.startISO) > now);
      const h = Number(istHM(x.startISO).slice(0, 2));
      assert.ok(h >= 8 && h < 21, istHM(x.startISO));
    }
  });

  test("no TSR email configured -> calendar not checked, still proposed", async () => {
    const saved = process.env.DEFAULT_AGENT_EMAIL;
    process.env.DEFAULT_AGENT_EMAIL = "";
    try {
      const r = await schedule.proposeCustomerCallback(req("call me in an hour"));
      assert.equal(r.proposal.tsrFree, null);
      assert.match(r.proposal.calendarNote, /DEFAULT_AGENT_EMAIL/);
    } finally {
      process.env.DEFAULT_AGENT_EMAIL = saved;
    }
  });

  test("the same message analysed twice produces one proposal", async () => {
    const p = req("lets meet at 1pm");
    assert.equal((await schedule.proposeCustomerCallback(p)).pendingApproval, true);
    assert.equal((await schedule.proposeCustomerCallback(p)).note, "already handled");
  });
});

describe("step 2: TSR approves -> Meet invite + email, CC manager and analyst", () => {
  const approve = (p, startISO, extra = {}) =>
    schedule.approveCustomerCallback({ ticketId: p.ticketId, customerName: p.customerName, subject: p.subject, quote: p.quote, startISO, ...extra });

  test("meeting invites customer, TSR, escalation manager and analyst", async () => {
    const p = req("x", { customerEmail: "pavan@cust.com" });
    const start = nextIst(14).toISOString();
    const r = await approve(p, start, { customerEmail: "pavan@cust.com" });
    assert.equal(r.scheduled, true);
    const ev = store.state().calendar[0];
    assert.equal(ev.startISO, start);
    for (const a of ["pavan@cust.com", AGENT, ...CC]) assert.ok(ev.attendees.includes(a), a);
    assert.ok(ev.meetLink.startsWith("https://meet.google.com/"));
  });

  test("one confirmation email to customer + TSR with the CC list", async () => {
    const p = req("x");
    const r = await approve(p, nextIst(16).toISOString(), { customerEmail: "pavan@cust.com" });
    assert.equal(mails().length, 1);
    assert.deepEqual(r.emailedTo, ["pavan@cust.com", AGENT]);
    assert.deepEqual(r.cc, CC);
    assert.match(mails()[0].title, new RegExp(`cc ${CC.join(",")}`));
    assert.match(mails()[0].title, /confirmed/);
    assert.match(mails()[0].body, /Join: https:\/\/meet\.google\.com/);
    assert.match(mails()[0].body, /4:00 PM/);
    assert.match(mails()[0].body, /IST/);
  });

  test("approving a suggested slot books that slot", async () => {
    const at = nextIst(14);
    busy(at.toISOString(), 60);
    const prop = (await schedule.proposeCustomerCallback(req("can we meet at 2pm"))).proposal;
    const pick = prop.suggestedSlots[0];
    const r = await approve(prop, pick.startISO);
    assert.equal(r.startISO, pick.startISO);
    assert.equal(store.state().calendar.find((e) => e.title.includes(prop.ticketId)).startISO, pick.startISO);
  });

  test("a slot in the past is refused", async () => {
    const r = await approve(req("x"), new Date(Date.now() - 3600e3).toISOString());
    assert.equal(r.scheduled, false);
    assert.match(r.note, /past/);
    assert.equal(store.state().calendar.length, 0);
  });

  test("malformed customer emails are dropped but the booking still succeeds", async () => {
    for (const bad of ["bad,email@x,com", "no-at-sign", "a@b", "two@@x.com", "sp ace@x.com"]) {
      store.resetAll();
      const r = await approve(req("x"), nextIst(15).toISOString(), { customerEmail: bad });
      assert.equal(r.scheduled, true, bad);
      assert.match(r.note, /no valid email/, bad);
      assert.ok(!store.state().calendar[0].attendees.includes(bad), bad);
    }
  });

  test("addresses with the letter 's' are accepted (regression)", async () => {
    await approve(req("x"), nextIst(15).toISOString(), { customerEmail: "sam.stevens@sales.example.com" });
    assert.ok(store.state().calendar[0].attendees.includes("sam.stevens@sales.example.com"));
  });

  test("a second approval for the same case moves the meeting and mails old + new time", async () => {
    const p = req("x");
    await approve(p, nextIst(14).toISOString());
    const link = store.state().calendar[0].meetLink;
    const r = await approve(p, nextIst(17).toISOString());
    assert.equal(r.rescheduled, true);
    assert.equal(store.state().calendar.length, 1);
    assert.equal(store.state().calendar[0].meetLink, link);
    assert.equal(istHM(store.state().calendar[0].startISO), "17:00");
    const mail = mails().find((m) => m.title.includes("moved to"));
    assert.ok(mail);
    assert.match(mail.body, /Previously: .*2:00 PM IST/);
    assert.match(mail.body, /5:00 PM/);
  });

  test("approving the time it is already booked at changes nothing", async () => {
    const p = req("x");
    const at = nextIst(14).toISOString();
    await approve(p, at);
    const before = mails().length;
    const r = await approve(p, at);
    assert.match(r.note, /already scheduled/);
    assert.equal(mails().length, before);
  });
});

describe("one-shot scheduling (no HITL, used by scripts)", () => {
  test("'in 30 minutes' books 30 minutes out", async () => {
    const r = await schedule.scheduleCustomerCallback(req("can we talk in 30 minutes"));
    assert.equal(r.scheduled, true);
    assert.ok(Math.abs(minutesAhead(r.startISO) - 30) <= 1);
  });
  test("no time given defaults to 30 minutes out", async () => {
    assert.ok(Math.abs(minutesAhead((await schedule.scheduleCustomerCallback(req("Can we connect in meet?"))).startISO) - 30) <= 1);
  });
  test("the same message analysed twice books only once", async () => {
    const p = req("lets meet at 1pm");
    assert.equal((await schedule.scheduleCustomerCallback(p)).scheduled, true);
    assert.equal((await schedule.scheduleCustomerCallback(p)).scheduled, false);
    assert.equal(store.state().calendar.length, 1);
  });
});

describe("CC on every email", () => {
  test("alert/escalation emails are CC'd too, without duplicating the recipient", async () => {
    await workspace.sendEmail(CC[0], "Escalation: CASE-9", "body");
    await workspace.sendEmail("someone@x.com", "Note", "body");
    const [second, first] = mails();
    assert.match(first.title, new RegExp(`\\(cc ${CC[1]}\\):`), "manager is not CC'd on a mail addressed to them");
    assert.match(second.title, new RegExp(`cc ${CC.join(",")}`));
  });

  test("ccList ignores blanks, invalid entries and duplicates", () => {
    const saved = process.env.NOTIFY_CC_EMAILS;
    process.env.NOTIFY_CC_EMAILS = " A@x.com, ,bad, a@x.com ,b@y.org";
    try {
      assert.deepEqual(workspace.ccList(), ["a@x.com", "b@y.org"]);
      assert.deepEqual(workspace.ccList(["B@Y.org"]), ["a@x.com"]);
    } finally {
      process.env.NOTIFY_CC_EMAILS = saved;
    }
  });
});

describe("email templates", () => {
  const base = {
    ticketId: "INC-7001", customerName: "pavan", subject: "storage", quote: "lets meet at 2 PM",
    startISO: "2026-12-06T08:30:00.000Z", endISO: "2026-12-06T09:00:00.000Z",
    meetLink: "https://meet.google.com/abc-defg-hij", tsrEmail: AGENT, customerInvited: true, cc: CC,
  };

  test("confirmation shows the IST time, a Join button and the CC list", () => {
    const m = templates.renderCallEmail({ ...base, kind: "confirmed" });
    assert.match(m.subject, /\[INC-7001\] Support call confirmed · Sun, Dec 6, 2:00 PM IST/);
    assert.match(m.html, /Sun, Dec 6 · 2:00 PM – 2:30 PM IST/);
    assert.match(m.html, /href="https:\/\/meet\.google\.com\/abc-defg-hij"[^>]*>Join Google Meet/);
    assert.match(m.html, /escalation\.manager@example\.com/);
    assert.doesNotMatch(m.html, /7:30 PM|19:30/);
  });

  test("reschedule shows the old time struck through", () => {
    const m = templates.renderCallEmail({ ...base, kind: "rescheduled", previousStartISO: "2026-12-06T07:30:00.000Z" });
    assert.match(m.subject, /moved to/);
    assert.match(m.html, /line-through">Sun, Dec 6, 1:00 PM IST/);
  });

  test("customer text is HTML-escaped", () => {
    const m = templates.renderCallEmail({ ...base, kind: "confirmed", quote: '<script>alert("x")</script>' });
    assert.doesNotMatch(m.html, /<script>/);
    assert.match(m.html, /&lt;script&gt;/);
  });

  test("notices are wrapped, links clickable, escalations red", () => {
    const h = templates.renderNoticeEmail("Escalation: CASE-1 missed", "Overdue.\n\nMeet: https://meet.google.com/x");
    assert.match(h, /#c5221f/);
    assert.match(h, /<a href="https:\/\/meet\.google\.com\/x"/);
  });
});
