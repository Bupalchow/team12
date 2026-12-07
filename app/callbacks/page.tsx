"use client";
import { useCallback, useEffect, useState } from "react";
import type { Alert, CalendarEvent, OutboxItem, Sev } from "@/lib/callback/types";

interface Snapshot {
  now: string; live: boolean; gemini: boolean;
  alerts: Alert[]; outbox: OutboxItem[]; calendar: CalendarEvent[];
}

const AGENT = "agent@support.example.com";
const CLIENT = "client@customer.com";
const fmt = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const COLORS: Record<string, string> = {
  ALERTED: "bg-amber-100 text-amber-800", RESOLVED: "bg-green-100 text-green-800",
  ESCALATED: "bg-red-100 text-red-800", SNOOZED: "bg-blue-100 text-blue-800", CANCELLED: "bg-gray-200 text-gray-700",
  SCHEDULED: "bg-green-100 text-green-800",
};

export default function CallbacksPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [form, setForm] = useState({ caseId: "CASE-4092", direction: "outbound", severity: "P2" as Sev, body: "" });

  const refresh = useCallback(async () => {
    setSnap(await (await fetch("/api/callbacks", { cache: "no-store" })).json());
  }, []);
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(refresh, 3000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refresh]);

  const post = useCallback(async (body: object) => {
    setBusy(true);
    try {
      const r = await (await fetch("/api/callbacks", { method: "POST", body: JSON.stringify(body) })).json();
      if (r.result) setLog((l) => [`${new Date().toLocaleTimeString()} · ${r.result}`, ...l].slice(0, 8));
      await refresh();
      return r;
    } finally { setBusy(false); }
  }, [refresh]);

  const ingest = (caseId: string, direction: "inbound" | "outbound", body: string, severity: Sev = "P2") =>
    post({ action: "ingest", message: {
      caseId, direction, body, severity, subject: `Re: ${caseId} API timeout`,
      from: direction === "outbound" ? AGENT : CLIENT, to: direction === "outbound" ? CLIENT : AGENT,
      agentEmail: AGENT, clientEmail: CLIENT,
    } });

  const nowIso = snap?.now ?? new Date().toISOString();
  const inHours = (h: number) => new Date(new Date(nowIso).getTime() + h * 3600_000).toISOString();

  const scenarios = [
    { name: "1 · Happy path", hint: "Agent promises a Meet → alert → approve → auto-resolve",
      run: async () => { await post({ action: "reset" }); await ingest("CASE-4092", "outbound",
        "I've reproduced the API timeout. Let me gather the trace logs and hop on a Google Meet call with you before 2:00 PM today."); } },
    { name: "2 · Out-of-band", hint: "Client asks → alert → agent books in Calendar → auto-resolve",
      run: async () => { await post({ action: "reset" }); await ingest("CASE-4100", "inbound",
        "Can someone jump on a quick Google Meet today to walk through this error?"); } },
    { name: "3 · SLA breach (P1)", hint: "Vague promise → inferred 1h SLA → escalate to manager",
      run: async () => { await post({ action: "reset" }); await ingest("CASE-4120", "outbound",
        "Thanks for the details, I'll give you a call soon.", "P1"); } },
  ];

  return (
    <div className="min-h-screen bg-[#f3f3f3] text-[#181818] p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Call Me Alert Assistant</h1>
            <p className="text-sm text-gray-600">Detect → Reconcile → Nudge (HITL) → Auto-resolve → Escalate</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2 py-1 rounded bg-white border">Virtual time <b>{snap ? fmt(snap.now) : "…"}</b></span>
            <span className={`px-2 py-1 rounded border ${snap?.gemini ? "bg-green-50" : "bg-amber-50"}`}>{snap?.gemini ? "Gemini intent" : "Rule-based intent (no key)"}</span>
            <span className={`px-2 py-1 rounded border ${snap?.live ? "bg-green-50" : "bg-amber-50"}`}>{snap?.live ? "Apps Script LIVE" : "Workspace MOCK"}</span>
            {[15, 60, 120].map((m) => (
              <button key={m} disabled={busy} onClick={() => post({ action: "advance", minutes: m })}
                className="px-2 py-1 rounded bg-[#1a73e8] text-white disabled:opacity-50">+{m >= 60 ? m / 60 + "h" : m + "m"}</button>
            ))}
            <button disabled={busy} onClick={() => post({ action: "tick" })} className="px-2 py-1 rounded border bg-white">Run tick</button>
            <button disabled={busy} onClick={() => post({ action: "reset" })} className="px-2 py-1 rounded border bg-white">Reset</button>
          </div>
        </header>

        <section className="grid sm:grid-cols-3 gap-3">
          {scenarios.map((s) => (
            <button key={s.name} disabled={busy} onClick={s.run}
              className="text-left bg-white border rounded-lg p-3 hover:border-[#1a73e8] disabled:opacity-50">
              <div className="font-medium text-sm">{s.name}</div>
              <div className="text-xs text-gray-600">{s.hint}</div>
            </button>
          ))}
        </section>

        <section className="bg-white border rounded-lg p-3 space-y-2">
          <div className="text-sm font-medium">Send a message into the pipeline</div>
          <div className="flex flex-wrap gap-2 text-sm">
            <input className="border rounded px-2 py-1 w-32" value={form.caseId} onChange={(e) => setForm({ ...form, caseId: e.target.value })} />
            <select className="border rounded px-2 py-1" value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
              <option value="outbound">Agent → client</option><option value="inbound">Client → agent</option></select>
            <select className="border rounded px-2 py-1" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as Sev })}>
              <option>P1</option><option>P2</option><option>P3</option></select>
            <input className="border rounded px-2 py-1 flex-1 min-w-64" placeholder="e.g. Actually, email works better — no need for a Meet."
              value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <button disabled={busy || !form.body.trim()} className="px-3 py-1 rounded bg-[#1a73e8] text-white disabled:opacity-50"
              onClick={() => ingest(form.caseId, form.direction as "inbound" | "outbound", form.body, form.severity)}>Send</button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {[["Cancel: email is fine", "inbound", "Actually, email works better. No need for a Meet call."],
              ["Defer: tomorrow", "outbound", "Can we push the call to tomorrow? I'm stuck on another incident."],
              ["Angry follow-up", "inbound", "Still waiting for that call. This is unacceptable, we are down!"],
              ["Rhetorical (should ignore)", "outbound", "Logs look fine, I'll call it a day and review the API call tomorrow."]].map(([l, d, b]) => (
              <button key={l} disabled={busy} className="px-2 py-1 rounded border bg-gray-50"
                onClick={() => ingest(form.caseId, d as "inbound" | "outbound", b, form.severity)}>{l}</button>))}
          </div>
          {log.length > 0 && <div className="text-xs text-gray-600 font-mono">{log.map((l, i) => <div key={i}>{l}</div>)}</div>}
        </section>

        <div className="grid lg:grid-cols-3 gap-4">
          <section className="lg:col-span-2 space-y-3">
            <h2 className="text-sm font-semibold">Alert ledger ({snap?.alerts.length ?? 0})</h2>
            {snap?.alerts.length === 0 && <div className="text-sm text-gray-500 bg-white border rounded-lg p-4">No alerts. Run a scenario above.</div>}
            {snap?.alerts.map((a) => (
              <div key={a.id} className="bg-white border rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{a.caseId}</b><span className="text-xs px-1.5 rounded bg-gray-100">{a.severity}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${COLORS[a.status]}`}>{a.status}</span>
                  <span className="text-xs text-gray-500">{a.direction === "AGENT_PROMISE" ? "Agent promise" : "Client request"} · {a.intentSource} · conf {a.confidence}</span>
                </div>
                <blockquote className="border-l-4 border-[#1a73e8] pl-2 text-sm italic">“{a.quote}”</blockquote>
                <div className="text-xs text-gray-700">Deadline <b>{fmt(a.deadlineISO)}</b> · escalates {fmt(a.escalateAtISO)} — {a.deadlineReason}</div>
                {a.meetLink && <div className="text-xs">Meet: <a className="text-[#1a73e8] underline" href={a.meetLink}>{a.meetLink}</a> · {a.resolvedBy}</div>}
                {["ALERTED", "SNOOZED", "ESCALATED"].includes(a.status) && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {a.slots.slice(0, 3).map((s, i) => (
                      <button key={i} disabled={busy} onClick={() => post({ action: "approve", alertId: a.id, slotIndex: i })}
                        className="px-2 py-1 rounded bg-green-600 text-white">Approve &amp; send invite {fmt(s.startISO)}</button>))}
                    {!a.slots.length && <button disabled={busy} onClick={() => post({ action: "approve", alertId: a.id })} className="px-2 py-1 rounded bg-green-600 text-white">Approve &amp; send invite now</button>}
                    <button disabled={busy} onClick={() => post({ action: "manual_event", title: `[${a.caseId}] sync (manual)`, startISO: inHours(1), endISO: inHours(1.5), attendees: [a.agentEmail, a.clientEmail] })}
                      className="px-2 py-1 rounded border bg-white">Agent books manually in Calendar</button>
                    <button disabled={busy} onClick={() => post({ action: "dismiss", alertId: a.id })} className="px-2 py-1 rounded border bg-white">Dismiss</button>
                  </div>)}
                <details className="text-xs text-gray-600"><summary className="cursor-pointer">Audit trail ({a.audit.length})</summary>
                  <ul className="mt-1 space-y-0.5 font-mono">{a.audit.map((e, i) => <li key={i}>{fmt(e.ts)} · {e.event} · {e.actor} · {e.detail}</li>)}</ul></details>
              </div>))}

          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Outbox (Chat · Gmail · Calendar)</h2>
            {snap?.outbox.length === 0 && <div className="text-sm text-gray-500 bg-white border rounded-lg p-4">Nothing sent yet.</div>}
            {snap?.outbox.map((o) => (
              <div key={o.id} className="bg-white border rounded-lg p-3 text-xs">
                <div className="flex justify-between"><b>{o.channel === "chat-agent" ? "Chat → Agent" : o.channel === "chat-manager" ? "Chat → Manager" : o.channel === "gmail" ? "Gmail" : "Calendar"}</b><span className="text-gray-500">{fmt(o.ts)}</span></div>
                <div className="font-medium mt-0.5">{o.title}</div>
                <pre className="whitespace-pre-wrap text-gray-700 mt-1 font-sans">{o.body}</pre>
              </div>))}
          </section>
        </div>
      </div>
    </div>
  );
}
