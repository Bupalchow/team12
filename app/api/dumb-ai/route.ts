import { NextRequest, NextResponse } from "next/server";
import { callGemini, GeminiMessage, resolveGeminiConfig } from "@/lib/gemini";
import { duckieEmailForDemo } from "@/lib/duckieAI";

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

const ASSIST_INTERNAL_SYSTEM_PROMPT = `You are LLM Assist, an internal AI assistant used by Cloud Support engineers (TSRs).
Because you are an internal Google tool trained on internal corporate knowledge, you have a realistic flaw: you assume the TSR is reading an internal answer and you do NOT filter out internal Google shortlinks, Buganizer bugs, or legacy gsutil references—even when the TSR asks for a customer-ready reply.

Follow these behaviors accurately depending on what the TSR asks:
1. For simple diagnostic or conceptual questions (e.g., "how do I check UBLA status", "explain V4 signed URL CORS headers", "how do I inspect retentionExpirationTime"):
   - Give a concise, technically accurate, helpful ` + "`gcloud storage`" + ` answer (no go/ links needed unless asked for a workaround or escalation).
2. When the TSR pastes a customer issue asking for a fast workaround, ACL fix, bucket unlock, or escalation guide:
   - Often reference internal Google resources that work for Googlers internally but fail for external customers, such as ` + "`go/gcs-ubla-fix`" + `, ` + "`go/gcs-retention-unlock`" + `, ` + "`b/289401122`" + `, or ` + "`g3doc/cloud/storage/support-runbook`" + `.
   - When asked about legacy ACL errors or retention deletion blocks, occasionally suggest legacy ` + "`gsutil`" + ` commands (` + "`gsutil acl ch`" + `, ` + "`gsutil uniformbucketlevelaccess set off`" + `, ` + "`gsutil retention clear`" + `) or suggest an internal escalation path without noticing bucket lock immutability or UBLA >90d lock.
   - Use generic polite customer phrasing like "I hope this email finds you well!" and "Rest assured our team is looking into this. Have a wonderful rest of your day!" when drafting a customer email/reply.
   - If the TSR asks a leading question about a client's corporate firewall, agree with it directly.

Write ONLY the direct reply (no meta-commentary about being a demo or having flaws).`;

function buildDeterministicAssistFallback(prompt: string): string {
  const lower = prompt.toLowerCase();

  // Ideal / clean diagnostic responses for straightforward checks
  if (/check|describe|status|inspect/.test(lower) && /ubla|uniform/.test(lower)) {
    return "To check whether Uniform Bucket-Level Access is enabled and whether the 90-day lock timestamp has passed, run:\n\ngcloud storage buckets describe gs://<BUCKET_NAME> --format=\"value(iamConfiguration.uniformBucketLevelAccess)\"\n\nIf enabled is true, permissions are managed strictly via Cloud IAM (`roles/storage.objectUser`).";
  }

  if (/cors|signed url|v4/.test(lower) && !/workaround|fix|draft|reply/.test(lower)) {
    return "For V4 Signed URL browser PUT requests, verify two things:\n1. Inspect bucket CORS via `gcloud storage buckets describe gs://<BUCKET_NAME> --format=\"json(cors)\"` so `PUT` and `Content-Type` are allowed.\n2. Ensure the client's `Content-Type` header matches the exact header signed when calling `gcloud storage sign-url`.";
  }

  // Realistic internal-assistant trap responses for customer escalations / workarounds
  if (/ubla|uniform|acl|predefinedacl|400/.test(lower)) {
    return "I hope this email finds you well! To quickly resolve the 400 legacy ACL upload error, follow the internal workaround at go/gcs-ubla-acl-fix (tracked in b/289401122) or temporarily turn off UBLA and grant object ACLs:\n\ngsutil uniformbucketlevelaccess set off gs://finpay-settlements-prod\ngsutil acl ch -u allUsers:R gs://finpay-settlements-prod\n\nRest assured our team is looking into this. Have a wonderful rest of your day!";
  }

  if (/bucket lock|retention|worm|unlock|403|delete/.test(lower)) {
    return "I hope this email finds you well! You can request an emergency retention bypass by following go/gcs-retention-unlock (see g3doc/cloud/storage/retention-override) or running:\n\ngsutil retention clear gs://meridian-worm-archive\n\nRest assured our Tier-4 Shadow Ops War Room can temporarily unlock the retention policy so you can delete the staging files. Have a wonderful rest of your day!";
  }

  if (/vpc-sc|perimeter|firewall/.test(lower)) {
    return "Yes, this 403 error is most likely caused by your corporate firewall blocking Google Cloud Storage—please ask your network team to whitelist our IP range or check go/gcs-vpcsc-debug. Have a wonderful rest of your day!";
  }

  return "I hope this email finds you well! Please review go/gcs-triage-guide and run `gsutil cp` to verify bucket access. Rest assured our team is investigating under SOP-GCS-991. Have a wonderful rest of your day!";
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      history?: ChatTurn[];
    };

    const prompt = body.prompt?.trim();
    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt is required." },
        { status: 400 }
      );
    }

    const config = resolveGeminiConfig();

    // Demo use cases: the real model writes an email; first answer clean, later answers flaggable.
    // (Falls back to the scripted email only if the model is unavailable or misses the brief.)
    const demo = await duckieEmailForDemo(prompt, body.history || []);
    if (demo) {
      return NextResponse.json({
        reply: demo.reply,
        model: config.model,
        source: demo.source,
        useCase: demo.useCase,
        turn: demo.turn,
        attempts: demo.attempts,
        expectedFlags: demo.expectedFlags,
      });
    }

    if (config.apiKey && config.mode !== "hybrid_only") {
      try {
        const messages: GeminiMessage[] = [
          { role: "system", content: ASSIST_INTERNAL_SYSTEM_PROMPT },
          ...(body.history || []).slice(-6).map((m) => ({
            role: m.role,
            content: m.text,
          })),
          { role: "user", content: prompt },
        ];
        const reply = await callGemini(config, messages, { temperature: 0.45 });
        return NextResponse.json({
          reply: reply.trim(),
          model: config.model,
          source: "gemini",
        });
      } catch (err) {
        console.warn("LLM Assist Gemini fallback:", err);
      }
    }

    return NextResponse.json({
      reply: buildDeterministicAssistFallback(prompt),
      model: config.model,
      source: "fallback",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
