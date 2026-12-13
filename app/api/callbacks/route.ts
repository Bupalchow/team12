import { NextRequest, NextResponse } from "next/server";
import * as engine from "@/lib/callback/engine";
import * as ws from "@/lib/callback/workspace";
import { advanceClock, now, resetAll, state } from "@/lib/callback/store";
import { DEFAULT_SLA } from "@/lib/callback/policy";
import { InboundMessage } from "@/lib/callback/types";


export async function GET() {
  const s = state();
  return NextResponse.json({
    now: now().toISOString(),
    live: ws.isLive(),
    gemini: Boolean(process.env.GEMINI_API_KEY),
    sla: DEFAULT_SLA,
    alerts: s.alerts,
    outbox: s.outbox,
    calendar: s.calendar,
  });
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    switch (b.action) {
      case "ingest": {
        const m: InboundMessage = { dateISO: now().toISOString(), messageId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...b.message };
        const r = await engine.ingestMessage(m);
        return NextResponse.json({ ok: true, ...r });
      }
      case "approve": return NextResponse.json({ ok: true, alert: await engine.approve(b.alertId, b.slotIndex ?? 0) });
      case "dismiss": return NextResponse.json({ ok: true, alert: engine.dismiss(b.alertId) });
      case "manual_event": {
        const e = ws.mockManualEvent({ title: b.title, startISO: b.startISO, endISO: b.endISO, attendees: b.attendees });
        return NextResponse.json({ ok: true, event: e });
      }
      case "advance": { advanceClock(Number(b.minutes) || 0); return NextResponse.json({ ok: true, ...(await engine.tick()) }); }
      case "tick": return NextResponse.json({ ok: true, ...(await engine.tick()) });
      case "reset": resetAll(); return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "bad action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "error" }, { status: 500 });
  }
}
