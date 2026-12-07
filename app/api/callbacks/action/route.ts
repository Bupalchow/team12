import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { approve, dismiss } from "@/lib/callback/engine";


// Target of the Chat card buttons (Approve / Dismiss). Signed with HMAC-SHA256(alertId+op, APPS_SCRIPT_TOKEN).
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const alertId = p.get("alertId") ?? "", op = p.get("op") ?? "", sig = p.get("sig") ?? "";
  const secret = process.env.APPS_SCRIPT_TOKEN ?? "";
  const hex = crypto.createHmac("sha256", secret).update(alertId + op).digest("hex");
  const ok = secret && sig.length === hex.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(hex));
  if (!ok) return new NextResponse("Invalid or expired link", { status: 403 });
  if (op === "approve") await approve(alertId, 0, "agent (chat)");
  else if (op === "dismiss") dismiss(alertId, "agent (chat)");
  else return new NextResponse("Unsupported op", { status: 400 });
  return new NextResponse(`Done: ${op} ${alertId}. You can close this tab.`);
}
