import { NextRequest, NextResponse } from "next/server";
import {
  appendLiveMessage,
  createLiveCase,
  deleteLiveCase,
  getLiveCase,
  listLiveCases,
  subscribeLiveCases,
} from "@/lib/liveCaseStore";
import { CaseChannel, ClientSentiment, Scenario } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("stream") === "1") {
    const encoder = new TextEncoder();
    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const pushCases = (cases: Scenario[]) => {
          try {
            controller.enqueue(
              encoder.encode(`event: cases\ndata: ${JSON.stringify({ cases })}\n\n`)
            );
          } catch {
            cleanup?.();
          }
        };

        pushCases(listLiveCases());

        const unsubscribe = subscribeLiveCases(pushCases);
        const heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch {
            cleanup?.();
          }
        }, 25000);

        cleanup = () => {
          clearInterval(heartbeat);
          unsubscribe();
          cleanup = null;
        };

        req.signal.addEventListener("abort", () => {
          cleanup?.();
          try {
            controller.close();
          } catch {
            // Already closed
          }
        });
      },
      cancel() {
        cleanup?.();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  const caseId = req.nextUrl.searchParams.get("caseId");
  if (caseId) {
    const found = getLiveCase(caseId);
    if (!found) {
      return NextResponse.json({ error: "Case not found" }, { status: 404 });
    }
    return NextResponse.json({ case: found });
  }
  return NextResponse.json({ cases: listLiveCases() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "create" | "message" | "delete";
      caseId?: string;
      customerName?: string;
      customerRole?: string;
      customerEmail?: string;
      channel?: CaseChannel;
      title?: string;
      description?: string;
      environmentConstraints?: string[];
      priority?: "P1 - Critical" | "P2 - High" | "P3 - Normal";
      clientSentiment?: ClientSentiment;
      templateId?: string;
      sender?: "customer" | "tsr" | "system";
      name?: string;
      text?: string;
      shielded?: boolean;
      aiTag?: string;
      fromEmail?: string;
      toEmail?: string;
      cc?: string;
      subject?: string;
    };

    if (body.action === "create") {
      if (!body.title?.trim() || !body.description?.trim()) {
        return NextResponse.json(
          { error: "Title and initial message are required." },
          { status: 400 }
        );
      }

      const created = createLiveCase({
        customerName: body.customerName || "Customer User",
        customerRole: body.customerRole,
        customerEmail: body.customerEmail,
        channel: body.channel,
        title: body.title,
        description: body.description,
        environmentConstraints: body.environmentConstraints,
        priority: body.priority,
        clientSentiment: body.clientSentiment,
        templateId: body.templateId,
      });

      return NextResponse.json({ ok: true, case: created }, { status: 201 });
    }

    if (body.action === "message") {
      if (!body.caseId || !body.text?.trim() || !body.sender) {
        return NextResponse.json(
          { error: "caseId, sender, and text are required." },
          { status: 400 }
        );
      }

      const updated = appendLiveMessage({
        caseId: body.caseId,
        sender: body.sender,
        name:
          body.name ||
          (body.sender === "customer" ? "Customer" : "Alex (Support)"),
        text: body.text.trim(),
        shielded: body.shielded,
        aiTag: body.aiTag,
        fromEmail: body.fromEmail,
        toEmail: body.toEmail,
        cc: body.cc,
        subject: body.subject,
      });

      if (!updated) {
        return NextResponse.json({ error: "Case not found." }, { status: 404 });
      }

      return NextResponse.json({ ok: true, case: updated });
    }

    if (body.action === "delete") {
      if (!body.caseId) {
        return NextResponse.json(
          { error: "caseId is required." },
          { status: 400 }
        );
      }
      const deleted = deleteLiveCase(body.caseId);
      return NextResponse.json({ ok: deleted });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
