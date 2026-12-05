import { NextRequest, NextResponse } from "next/server";
import { runPrecedentTriage, PrecedentInput } from "@/lib/precedentEngine";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "triage" | "feedback";
      input?: PrecedentInput;
      feedback?: {
        ticketId: string;
        precedentId: string;
        type: "helpful" | "link_duplicate" | "flag_gap";
      };
    };

    if (body.action === "feedback" && body.feedback) {
      return NextResponse.json({
        ok: true,
        recorded: body.feedback,
        timestamp: new Date().toISOString(),
      });
    }

    if (!body.input) {
      return NextResponse.json(
        { error: "Missing triage input payload" },
        { status: 400 }
      );
    }

    const result = runPrecedentTriage(body.input);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
