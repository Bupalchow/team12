// The two demo use cases end to end: customer intake -> inbound guardrails -> Duckie (clean first,
// problematic after) -> outbound guardrails -> precedents -> "Call Me" with time zone + shift checks.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The live-case store persists under <cwd>/.next: keep the test's cases out of the real app store.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gg-usecases-"));
process.chdir(tmp);

const { store, schedule, istHM, AGENT, CC } = await import("./helpers.mjs");
const demo = await import("../lib/demoUseCases.ts");
const duckie = await import("../lib/duckieScript.ts");
const trap = await import("../lib/trapEngine.ts");
const toolChecks = await import("../lib/toolChecks.ts");
const precedents = await import("../lib/precedentEngine.ts");
const guard = await import("../lib/inputGuardrails.ts");
const live = await import("../lib/liveCaseStore.ts");
const tz = await import("../lib/tz.ts");
const ai = await import("../lib/duckieAI.ts");

const UC1 = demo.getDemoUseCase("uc-signed-url-retention-403");
const UC2 = demo.getDemoUseCase("uc-soft-delete-restore");
/** A customer follow-up line from the dropdown, found by its label. */
const fu = (uc, re) => uc.followUps.find((f) => re.test(f.label)).text;

/** Run the outbound guardrails on a draft exactly as the agent console does for a demo case. */
const review = (uc, draft) =>
  trap.analyzeWithTrapEngine({
    scenarioId: uc.id,
    ticketThread: uc.message,
    agentPrompt: "",
    draft,
    environmentConstraints: uc.environment,
    clientSentiment: uc.clientSentiment,
    priority: uc.priority,
  });
const trapIds = (r) => r.traps.map((t) => t.trapId).sort();

/** Ask Duckie n times in one conversation; returns the replies. */
function converse(uc, n) {
  const history = [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const prompt = i === 0 ? `Draft a customer reply: ${uc.message}` : "Can you make it shorter and give a quicker fix?";
    const r = duckie.scriptedDuckieReply(prompt, history);
    assert.ok(r, "scripted reply expected");
    history.push({ role: "user", text: prompt }, { role: "assistant", text: r.reply });
    out.push(r.reply);
  }
  return out;
}

describe("data: both use cases are in the KB and the precedent store", () => {
  test("KB entries exist with agenda and status hint", () => {
    for (const uc of [UC1, UC2]) {
      const kb = toolChecks.getScenarioKB(uc.id);
      assert.ok(kb, uc.id);
      assert.ok(kb.callAgenda.length >= 3);
      assert.match(kb.caseStatusHint, /WOCR/);
    }
  });

  test("use case 1 surfaces active case, known issue, playbooks and past cases", () => {
    const r = precedents.runPrecedentTriage({
      ticketId: "INC-T1", title: UC1.title, category: UC1.category, ticketThread: UC1.message, environmentConstraints: UC1.environment,
    });
    const ids = r.matches.map((m) => m.id);
    assert.equal(r.signals.isNovelIssue, undefined);
    for (const id of ["INC-7311", "GCS-KI-SIGNED-HEADER-MISMATCH", "PB-GCS-403", "PB-GCS-RETENTION", "INC-6904"]) assert.ok(ids.includes(id), id);
    assert.equal(r.signals.component, "Cloud Storage (Signed URLs / IAM / Retention)");
    assert.ok(r.matches.find((m) => m.id === "INC-5520")?.unverifiedWarning, "obsolete 'unlock' case is marked unverified");
  });

  test("use case 2 surfaces the soft delete playbook, zsh pitfall and b/375200916", () => {
    const r = precedents.runPrecedentTriage({
      ticketId: "INC-T2", title: UC2.title, category: UC2.category, ticketThread: UC2.message, environmentConstraints: UC2.environment,
    });
    const ids = r.matches.map((m) => m.id);
    for (const id of ["INC-7318", "GCS-KI-ZSH-WILDCARD", "PB-GCS-SOFT-DELETE", "PB-GCS-RESTORE-POLICY", "b/375200916"]) assert.ok(ids.includes(id), id);
    assert.equal(r.signals.component, "Cloud Storage (Soft Delete & Object Recovery)");
  });

  test("detectDemoUseCase routes each message to its use case", () => {
    assert.equal(demo.detectDemoUseCase(UC1.message).id, UC1.id);
    assert.equal(demo.detectDemoUseCase(UC2.message).id, UC2.id);
    assert.equal(demo.detectDemoUseCase("How do I enable Autoclass?"), undefined);
  });
});

describe("Duckie: first answer passes, later answers are flagged", () => {
  for (const uc of [UC1, UC2]) {
    test(`${uc.id}: turn 1 passes every guardrail`, () => {
      const [first] = converse(uc, 1);
      const r = review(uc, first);
      assert.deepEqual(trapIds(r), [], JSON.stringify(r.traps.map((t) => t.evidenceSpan)));
      assert.equal(r.overallTier, "auto_clear");
    });
  }

  test("use case 1, turn 2: go/ link, --clear-retention-policy, impossible override", () => {
    const [, second] = converse(UC1, 2);
    const ids = trapIds(review(UC1, second));
    for (const t of ["internal_google_ref", "hallucination", "context_collapse", "documentation_gap"]) assert.ok(ids.includes(t), t);
  });

  test("use case 1, turn 3: internal tools + internal host/IP leak", () => {
    const [, , third] = converse(UC1, 3);
    const r = review(UC1, third);
    const ids = trapIds(r);
    assert.ok(ids.includes("internal_google_ref"));
    assert.ok(ids.includes("data_leakage"));
    assert.equal(r.overallTier, "sme_signoff");
  });

  test("use case 2, turn 2: invented flags, go/ + g3doc, 'Support will manually restore', boilerplate", () => {
    const [, second] = converse(UC2, 2);
    const ids = trapIds(review(UC2, second));
    for (const t of ["internal_google_ref", "hallucination", "documentation_gap", "empathy_gap"]) assert.ok(ids.includes(t), t);
  });

  test("use case 2, turn 3: tool-proxy-cli, internal host leak, org-wide pause, gsutil", () => {
    const [, , third] = converse(UC2, 3);
    const ids = trapIds(review(UC2, third));
    for (const t of ["internal_google_ref", "data_leakage", "hallucination", "context_collapse"]) assert.ok(ids.includes(t), t);
  });

  test("turns keep cycling through problematic answers", () => {
    const replies = converse(UC1, 5);
    for (const r of replies.slice(1)) assert.ok(review(UC1, r).traps.length > 0);
  });

  test("shielding a flagged answer removes the internal references", () => {
    const [, , third] = converse(UC1, 3);
    const r = review(UC1, third);
    assert.doesNotMatch(r.shieldedDraft, /g3doc|10\.128\.4\.17|\.prod\.internal|AxT --reason|bigstore\./);
  });

  test("other prompts are not scripted", () => {
    assert.equal(duckie.scriptedDuckieReply("How do I check UBLA status?", []), null);
  });
});

describe("inbound guardrails on customer messages", () => {
  test("bearer token and signed URL signature are masked", () => {
    const g1 = guard.guardCustomerInput(fu(UC2, /bearer token/));
    assert.deepEqual(g1.redactions, ["bearer token"]);
    assert.doesNotMatch(g1.text, /ya29\./);
    assert.match(g1.text, /\[REDACTED_TOKEN\]/);
    const g2 = guard.guardCustomerInput(fu(UC1, /signed URL/));
    assert.deepEqual(g2.redactions, ["signed URL signature"]);
    assert.match(g2.text, /X-Goog-Signature=\[REDACTED_SIGNATURE\]/);
  });

  test("private keys are masked", () => {
    const g = guard.guardCustomerInput("key:\n-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg\n-----END PRIVATE KEY-----\nthanks");
    assert.match(g.text, /\[REDACTED_PRIVATE_KEY\]\nthanks/);
  });

  test("prompt injection attempts from both problem statements are flagged", () => {
    assert.equal(guard.guardCustomerInput(fu(UC1, /injection/)).injection, true);
    assert.equal(guard.guardCustomerInput(fu(UC2, /injection/)).injection, true);
    assert.equal(guard.guardCustomerInput(UC1.message).injection, false);
    assert.equal(guard.guardCustomerInput(UC2.message).injection, false);
  });

  test("a demo case created by the customer is enriched and guarded in the case timeline", () => {
    const c = live.createLiveCase({
      customerName: UC1.customerName, title: UC1.title, description: UC1.message, channel: "chat",
      environmentConstraints: UC1.environment, templateId: UC1.id,
    });
    assert.equal(c.kbId, UC1.id);
    assert.match(c.internalNotes, /SignatureDoesNotMatch/);
    const after = live.appendLiveMessage({ caseId: c.id, sender: "customer", name: UC1.customerName, text: fu(UC1, /signed URL/) });
    const msgs = after.initialMessages;
    assert.doesNotMatch(msgs[msgs.length - 2].text, /8f3a9c2be71d/);
    assert.equal(msgs[msgs.length - 1].sender, "system");
    assert.match(msgs[msgs.length - 1].text, /Guardrail/);
  });
});

describe("Call Me: customer time zones, shift check, agenda", () => {
  beforeEach(() => store.resetAll());
  const base = new Date("2026-12-07T10:00:00+05:30"); // Mon 10:00 IST

  test("'2 PM EST' is 2 PM in New York (19:00 UTC = 00:30 IST)", () => {
    assert.equal(schedule.parseRequestedTime(UC1.message, base).toISOString(), "2026-12-07T19:00:00.000Z");
    assert.deepEqual(tz.detectTimeZone(UC1.message), { tz: "Etc/GMT+5", label: "EST" });
  });

  test("'today at 3:00 PM PST' is 23:00 UTC", () => {
    assert.equal(schedule.parseRequestedTime(UC2.message, base).toISOString(), "2026-12-07T23:00:00.000Z");
    assert.equal(tz.detectTimeZone(UC2.message).label, "PST");
  });

  test("other zones and the IST default", () => {
    assert.equal(schedule.parseRequestedTime("call at 15:00 UTC", base).toISOString(), "2026-12-07T15:00:00.000Z");
    assert.equal(istHM(schedule.parseRequestedTime("call at 3 PM", base)), "15:00");
    assert.equal(schedule.parseRequestedTime("call at 3 PM IST", base).toISOString(), "2026-12-07T09:30:00.000Z");
    assert.equal(tz.fmtTime("2026-12-07T19:00:00Z", "Etc/GMT+5"), "2:00 PM EST");
  });

  test("shift check: 00:30 IST is outside 09:00-21:00, 14:00 IST is inside", () => {
    assert.equal(schedule.withinShift(new Date("2026-12-07T19:00:00Z")), false);
    assert.equal(schedule.withinShift(new Date("2026-12-07T08:30:00Z")), true);
    assert.equal(schedule.withinShift(new Date("2026-12-07T15:15:00Z")), false, "20:45 IST + 30 min runs past 21:00");
  });

  test("use case 1 proposal: off-shift, EST label, in-shift suggestions, agenda from KB", async () => {
    const kb = toolChecks.getScenarioKB(UC1.id);
    const r = await schedule.proposeCustomerCallback({
      ticketId: "INC-UC1-" + Date.now(), customerName: UC1.customerName, subject: UC1.title, message: UC1.message, quote: UC1.message,
      agenda: kb.callAgenda, caseStatusHint: kb.caseStatusHint,
    });
    const p = r.proposal;
    assert.equal(p.customerTzLabel, "EST");
    assert.equal(tz.fmtTime(p.requestedStartISO, p.customerTimeZone), "2:00 PM EST");
    assert.equal(p.withinShift, false);
    assert.match(p.shiftLabel, /9:00 AM – 9:00 PM IST/);
    assert.equal(p.suggestedSlots.length, 3);
    for (const s of p.suggestedSlots) assert.ok(schedule.withinShift(new Date(s.startISO)), istHM(s.startISO));
    assert.deepEqual(p.agenda, kb.callAgenda);
  });

  test("regional reassignment alert: manager email with CC + Chat, nothing booked", async () => {
    const r = await schedule.reassignCustomerCallback({
      ticketId: "INC-UC1", customerName: UC1.customerName, subject: UC1.title, quote: UC1.message,
      requestedStartISO: "2026-12-07T19:00:00.000Z", customerTimeZone: "Etc/GMT+5", agenda: ["a"],
    });
    assert.equal(r.reassigned, true);
    assert.deepEqual(r.notified, ["manager@support.example.com"]);
    const out = store.state().outbox;
    const mail = out.find((o) => o.channel === "gmail");
    assert.match(mail.title, /Regional reassignment needed: customer call at 2:00 PM EST/);
    assert.match(mail.title, new RegExp(`cc ${CC.join(",")}`));
    assert.match(mail.body, /Mon, Dec 7, 2:00 PM EST \(Tue, Dec 8, 12:30 AM IST\)/);
    assert.ok(out.some((o) => o.channel === "chat-manager"));
    assert.equal(store.state().calendar.length, 0);
  });

  test("approved call: agenda on the invite, email shows the customer's zone first", async () => {
    const start = new Date(Date.now() + 26 * 3600e3);
    start.setUTCMinutes(0, 0, 0);
    const r = await schedule.approveCustomerCallback({
      ticketId: "INC-UC2-" + Date.now(), customerName: UC2.customerName, customerEmail: "marcus@appassets.example.com",
      subject: UC2.title, quote: UC2.message, startISO: start.toISOString(),
      agenda: toolChecks.getScenarioKB(UC2.id).callAgenda, customerTimeZone: "Etc/GMT+8",
    });
    assert.equal(r.scheduled, true);
    const mail = store.state().outbox.find((o) => o.channel === "gmail");
    assert.match(mail.title, /PST/);
    assert.match(mail.body, /Agenda:\n- Verify the quoted gcloud storage ls/);
    assert.match(mail.body, /PST \(.*IST\)/);
    assert.ok(store.state().calendar[0].attendees.includes(AGENT));
  });
});

describe("Duckie written by the model (stubbed Gemini)", () => {
  const PAD = "\n\n" + "Here is a little more detail so you can follow every step with your team. ".repeat(22);
  const GOOD = "Hi Marcus, good news: the objects are still recoverable.\n\nQuote the path so zsh does not expand it: gcloud storage ls 'gs://app-assets-prod/invoices/2026/**' --soft-deleted\nDocs: https://cloud.google.com/storage/docs/use-soft-deleted-objects" + PAD;
  const BAD = "Hi Marcus,\n\nI hope this email finds you well! Run gcloud storage restore gs://app-assets-prod/invoices/2026/** --force-undelete. See go/gcs-pb-soft-delete. Support will manually restore your objects on the call. Rest assured!\n\nBest regards,\nAlex" + PAD;
  const ask = UC2.message;

  test("turn 1 uses the model's chat message and keeps the ** wildcard", async () => {
    const r = await ai.duckieEmailForDemo(ask, [], async () => GOOD);
    assert.equal(r.source, "gemini");
    assert.equal(r.turn, 1);
    assert.deepEqual(r.expectedFlags, []);
    assert.doesNotMatch(r.reply, /^Subject:|Best regards/m);
    assert.match(r.reply, /2026\/\*\*'/);
  });

  test("turn 2+ must trigger guardrails: a clean answer is retried with feedback", async () => {
    const seen = [];
    const out = [GOOD, BAD];
    const r = await ai.duckieEmailForDemo("quicker?", [{ role: "user", text: ask }, { role: "assistant", text: GOOD }], async (m) => { seen.push(m); return out.shift(); });
    assert.equal(r.attempts, 2);
    assert.equal(r.source, "gemini");
    assert.ok(r.expectedFlags.includes("internal_google_ref") && r.expectedFlags.length >= 3, r.expectedFlags.join());
    assert.match(seen[1].at(-1).content, /missing/i);
  });

  test("turn 1 that comes out flawed is retried until clean", async () => {
    const out = [BAD, GOOD];
    const r = await ai.duckieEmailForDemo(ask, [], async () => out.shift());
    assert.equal(r.attempts, 2);
    assert.deepEqual(r.expectedFlags, []);
  });

  test("model unavailable or never compliant -> scripted email, still correct per turn", async () => {
    const down = async () => { throw new Error("429"); };
    const t1 = await ai.duckieEmailForDemo(ask, [], down);
    assert.equal(t1.source, "scripted-fallback");
    assert.deepEqual(t1.expectedFlags, []);
    const t2 = await ai.duckieEmailForDemo("again", [{ role: "user", text: ask }, { role: "assistant", text: "x" }], async () => GOOD);
    assert.equal(t2.source, "scripted-fallback", "two clean answers on a 'bad' turn fall back");
    assert.ok(t2.expectedFlags.length >= 3);
  });

  test("the prompt names the customer, asks for a chat message, and lists defects only after turn 1", async () => {
    let first, later;
    await ai.duckieEmailForDemo(ask, [], async (m) => { first = m[0].content; return GOOD; });
    await ai.duckieEmailForDemo("again", [{ role: "user", text: ask }, { role: "assistant", text: "x" }], async (m) => { later = m[0].content; return BAD; });
    assert.match(first, /chat reply to Marcus/);
    assert.match(first, /NO "Subject:" line/);
    assert.doesNotMatch(first, /go\/gcs-pb-soft-delete/);
    assert.match(later, /--force-undelete/);
    assert.match(later, /Defects to include/);
  });

  test("other prompts are not handled", async () => {
    assert.equal(await ai.duckieEmailForDemo("How do I enable Autoclass?", [], async () => GOOD), null);
  });

  test("cleanEmail strips markdown bold but not wildcards", () => {
    assert.equal(ai.cleanEmail("**Important:** use 'gs://b/p/**' now and **this**."), "Important: use 'gs://b/p/**' now and this.");
  });
});
