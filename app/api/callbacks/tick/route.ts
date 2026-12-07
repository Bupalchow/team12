import { NextRequest, NextResponse } from "next/server";
import { tick } from "@/lib/callback/engine";


// Called every minute by the Apps Script time-driven trigger with new Gmail messages.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!process.env.APPS_SCRIPT_TOKEN || b.token !== process.env.APPS_SCRIPT_TOKEN)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Apps Script sends `date`; the engine expects `dateISO`.
  const messages = (b.newMessages ?? [])
    .filter((m: { caseId?: string }) => m.caseId)
    .map((m: { date?: string; dateISO?: string }) => ({ ...m, dateISO: m.dateISO ?? m.date ?? new Date().toISOString() }));
  return NextResponse.json({ ok: true, ...(await tick(messages)) });
}
