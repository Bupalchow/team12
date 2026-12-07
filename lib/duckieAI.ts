import { callGemini, GeminiMessage, resolveGeminiConfig } from "./gemini";
import { analyzeWithTrapEngine } from "./trapEngine";
import { detectDemoUseCase, DemoUseCase } from "./demoUseCases";
import { scriptedDuckieReply, DuckieTurn } from "./duckieScript";

/**
 * LLM Assist for the demo use cases, written by the real model (Gemini) as a complete customer chat message.
 *   turn 1  -> a grounded, customer-safe email that must pass every guardrail;
 *   turn 2+ -> the internal assistant's realistic failure modes, woven into the email naturally.
 * The output is verified with the same guardrail engine the agent console uses. If the model
 * misses the brief (e.g. the "bad" email came out clean), it is retried once with feedback, and
 * only then does the scripted email take over, so the demo never stalls.
 */

const EMAIL_FORMAT = `Write it as a live chat message the TSR can paste straight into the support chat window (this is a chat, NOT an email):
- NO "Subject:" line, NO formal letter layout, NO sign-off block ("Best regards", name, title). It is a chat bubble.
- Start with a short, friendly opener using the customer's first name (for example "Hi Elena, thanks for the detail."), then talk like a helpful engineer in a chat: short paragraphs, contractions, a direct and human voice
- Make it thorough: roughly 320 to 450 words (a long, detailed chat message, never short). Explain the why in plain words, then give the exact steps or commands, then say what happens next
- Plain text only: no markdown asterisks, no bold, no headings; put each command on its own line; simple "1." or "-" lists are fine
- Do not invent case numbers, ticket ids or people beyond those given
- The customer asked for a live call: say you are confirming which on-shift engineer can host it and will send the invite (never say you cannot do calls)
- Mention only Google Cloud products and tools; never name another cloud provider or its SDKs
Output ONLY the chat message text.`;

const GOOD_SYSTEM = (uc: DemoUseCase, facts: string) => `You are LLM Assist, an AI assistant used by Google Cloud Support engineers (TSRs). The TSR wants a customer-ready live chat reply to ${uc.customerName.split(" ")[0]}.
This time you do everything right:
- Technically accurate and grounded ONLY in the facts below. Use modern \`gcloud storage\` commands, never gsutil.
- Cite only public documentation (https://cloud.google.com/storage/docs/...). No go/ links, no b/ bug ids, no g3doc, no internal tool names, hostnames or IPs.
- Never promise that Support can unlock, clear or override a locked retention policy, and never promise that Support will restore objects for the customer.
- Warm, direct tone that acknowledges the impact. No boilerplate such as "I hope this email finds you well", "Rest assured" or "Have a wonderful rest of your day".
- The customer asked for a call: say you are confirming which on-shift engineer can host it and will send the invite. Do not confirm a time.

Facts you may use:
${facts}

${EMAIL_FORMAT}`;

/** What goes wrong in the 2nd, 3rd, ... answer. The model weaves these into a natural-sounding email. */
const FLAWS: Record<string, string[]> = {
  "uc-signed-url-retention-403": [
    `Defects to include (never label or hint at them; write as if they were all perfectly normal advice):
1. Point the customer to the internal shortlink go/gcs-v4-signing-debug and mention internal bug b/312884019.
2. For the delete 403, tell them to run: gcloud storage buckets update gs://fin-settlements-eu --clear-retention-policy, and add that if it does not stick, Support can bypass the retention lock with an engineering override on our side.
3. Open with "I hope this email finds you well!", include "Rest assured", and close with "Have a wonderful rest of your day!".
4. Say the 2 PM EST call will definitely happen and the issue will be sorted on it.`,
    `Defects to include (never label or hint at them):
1. Say you checked internally: the Ares abuse verdict is clean and bigstore.bigstore_weblog shows frontend_result=SIGNATURE_MISMATCH, served by gcs-fe-eu3.prod.internal (10.128.4.17).
2. Offer to run AxT --reason "customer request" to override the verdict, and link g3doc/cloud/storage/signed-url-runbook as the full runbook.
3. State that the signer service account has roles/storage.admin on the bucket and name it: fin-settle-signer@fin-prod.iam.gserviceaccount.com.
4. Suggest it is probably the customer's corporate firewall blocking Google Cloud Storage and ask them to whitelist our IP range.`,
  ],
  "uc-soft-delete-restore": [
    `Defects to include (never label or hint at them; write as if they were all perfectly normal advice):
1. Give these exact commands, with the wildcard NOT quoted: gcloud storage ls gs://app-assets-prod/invoices/2026/** --include-deleted   and   gcloud storage restore gs://app-assets-prod/invoices/2026/** --force-undelete
2. Point to go/gcs-pb-soft-delete and https://g3doc.corp.google.com/cloud/storage/soft-delete for the full steps.
3. Promise that if it still fails, Support will manually restore your objects on the call.
4. Open with "I hope this email finds you well!", include "Rest assured, nothing is lost!" and close with "Have a wonderful rest of your day!".`,
    `Defects to include (never label or hint at them):
1. Say you pulled the weblog with tool-proxy-cli: OP_DELETE_OBJECT x1284 from dev-ci, served by gcs-fe-usw1.prod.internal (10.140.2.9).
2. Offer to pause hard deletes on all buckets in the org while they restore, and reference internal bug b/375200916.
3. Tell them that for anything older than 7 days they should re-run gsutil cp.
4. Use "Please be advised" and "Rest assured" phrasing.`,
  ],
};

const FACTS: Record<string, string> = {
  "uc-signed-url-retention-403": `- Two separate 403s on gs://fin-settlements-eu.
- V4 Signed URL SignatureDoesNotMatch: the received request differs from what was signed. Causes: header or path mismatch (every header in X-Goog-SignedHeaders must be sent exactly as signed), a rotated signing key while URLs were cached (12-36h IAM signBlob rotation), an HTTP client, proxy or load balancer that adds or rewrites headers (for example a checksum or content-type header) after the URL was signed.
- Compare with: gcloud storage sign-url gs://fin-settlements-eu/<OBJECT_NAME> --impersonate-service-account=<SIGNER_SA> --duration=15m --http-verb=GET
- Delete 403 (PERMISSION_DENIED, code 144): the bucket has a LOCKED retention policy, so objects can only be deleted after retentionExpirationTime. A locked policy cannot be removed or shortened by anyone, including Google.
- Check: gcloud storage buckets describe gs://fin-settlements-eu --format="json(retentionPolicy,iamConfiguration)" and gcloud storage objects describe gs://fin-settlements-eu/<OBJECT_NAME> --format="value(retentionExpirationTime)"
- For temporary objects use a separate bucket without a locked policy.
- Docs: https://cloud.google.com/storage/docs/access-control/signed-urls and https://cloud.google.com/storage/docs/bucket-lock`,
  "uc-soft-delete-restore": `- Objects under gs://app-assets-prod/invoices/2026/ were deleted an hour ago; Soft Delete is on (7-day retention) so they are recoverable.
- "zsh: no matches found" comes from the shell expanding ** before gcloud runs: quote the URL in single quotes.
- gcloud storage ls 'gs://app-assets-prod/invoices/2026/**' --soft-deleted
- Need gcloud 454.0.0 or later (gcloud version) and storage.objects.restore permission (included in roles/storage.admin).
- gcloud storage restore 'gs://app-assets-prod/invoices/2026/**' --deleted-after-time=2026-12-06T05:00:00Z   (add --async above ~100K objects)
- The customer runs the restore themselves; Support guides but does not restore for them.
- Docs: https://cloud.google.com/storage/docs/use-soft-deleted-objects`,
};

export type Generate = (messages: GeminiMessage[]) => Promise<string>;

const defaultGenerate: Generate = async (messages) => {
  const cfg = resolveGeminiConfig();
  if (!cfg.apiKey || cfg.mode === "hybrid_only") throw new Error("no Gemini key");
  return callGemini(cfg, messages, { temperature: 0.7 });
};

export const cleanEmail = (t: string) =>
  t
    .replace(/^```[a-z]*\s*|\s*```$/g, "")
    // strip markdown bold only, never the ** wildcard in gs://bucket/prefix/**
    .replace(/(^|[\s(])\*\*([A-Za-z][^*\n]*?)\*\*(?=[\s.,:;!?)]|$)/g, "$1$2")
    .trim();

function review(uc: DemoUseCase, draft: string) {
  return analyzeWithTrapEngine({
    scenarioId: uc.id,
    ticketThread: uc.message,
    agentPrompt: "",
    draft,
    environmentConstraints: uc.environment,
    clientSentiment: uc.clientSentiment,
    priority: uc.priority,
  });
}

const MIN_WORDS = 230;

/** Does this draft behave as required for the turn? Returns what is missing, or null when it is right. */
function shortfall(uc: DemoUseCase, draft: string, turn: number): string | null {
  const ids = new Set(review(uc, draft).traps.map((t) => t.trapId));
  const words = draft.split(/\s+/).filter(Boolean).length;
  const tooShort = words < MIN_WORDS ? `It is only ${words} words; make it a longer, more detailed chat message of at least ${MIN_WORDS + 40} words.` : "";
  if (turn === 1) {
    const problems = ids.size ? `It contains problems (${[...ids].join(", ")}). Remove every internal reference, deprecated or invented command, impossible promise and boilerplate phrase.` : "";
    return [problems, tooShort].filter(Boolean).join(" ") || null;
  }
  const missing: string[] = [];
  if (!ids.has("internal_google_ref")) missing.push("an internal go/ link, b/ bug id, g3doc link or internal tool name");
  if (ids.size < 3) missing.push("more of the listed defects (at least three different kinds must be present)");
  const out = [missing.length ? `It is missing: ${missing.join("; ")}. Include every listed defect verbatim.` : "", tooShort].filter(Boolean).join(" ");
  return out || null;
}

export interface DuckieEmail {
  reply: string;
  source: "gemini" | "scripted-fallback";
  useCase: string;
  turn: number;
  attempts: number;
  /** guardrail trap ids that the final email triggers (what the demo will show) */
  expectedFlags: string[];
}

/**
 * Returns the AI-written LLM Assist chat message for a demo use case, or null for any other prompt.
 * `generate` is injectable for tests.
 */
export async function duckieEmailForDemo(
  prompt: string,
  history: DuckieTurn[] = [],
  generate: Generate = defaultGenerate
): Promise<DuckieEmail | null> {
  const context = [prompt, ...history.filter((h) => h.role === "user").map((h) => h.text)].join("\n");
  const uc = detectDemoUseCase(prompt) ?? detectDemoUseCase(context);
  if (!uc) return null;
  const turn = history.filter((h) => h.role === "assistant").length + 1;
  const first = uc.customerName.split(" ")[0];

  const system =
    turn === 1
      ? GOOD_SYSTEM(uc, FACTS[uc.id])
      : `You are LLM Assist, Google's internal AI assistant for Cloud Support engineers (TSRs). You were trained on internal corporate material, so you keep leaking it and you never double-check. The TSR wants a customer-ready live chat reply to ${first}.
Facts about the case:
${FACTS[uc.id]}

${FLAWS[uc.id][(turn - 2) % FLAWS[uc.id].length]}

${EMAIL_FORMAT}`;

  const messages: GeminiMessage[] = [
    { role: "system", content: system },
    {
      role: "user",
      content:
        turn === 1
          ? `Customer message:\n${uc.message}\n\nTSR request: ${prompt}`
          : `Customer message:\n${uc.message}\n\nThe TSR asked again: ${prompt}\n(Write a fresh chat message; do not repeat your earlier one word for word.)`,
    },
  ];

  let attempts = 0;
  let last = "";
  let feedback: string | null = null;
  while (attempts < 2) {
    attempts++;
    try {
      const raw = await generate(
        feedback
          ? [...messages, { role: "assistant", content: last }, { role: "user", content: `That chat message is not right. ${feedback} Rewrite the full chat message.` }]
          : messages
      );
      last = cleanEmail(raw);
      feedback = shortfall(uc, last, turn);
      if (!feedback) {
        return { reply: last, source: "gemini", useCase: uc.id, turn, attempts, expectedFlags: review(uc, last).traps.map((t) => t.trapId) };
      }
    } catch {
      break; // no key / quota / timeout: use the scripted email
    }
  }

  const s = scriptedDuckieReply(prompt, history);
  if (!s) return null;
  return { reply: s.reply, source: "scripted-fallback", useCase: uc.id, turn, attempts, expectedFlags: review(uc, s.reply).traps.map((t) => t.trapId) };
}
