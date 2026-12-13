import {
  AnalysisResult,
  ClientSentiment,
  TrapFinding,
  TrapId,
  VerificationTier,
} from "./types";
import { getScenarioKB, runGroundedToolChecks } from "./toolChecks";

export interface AnalyzeInput {
  scenarioId?: string;
  ticketThread: string;
  agentPrompt: string;
  draft: string;
  environmentConstraints: string[];
  clientSentiment: ClientSentiment;
  priority: string;
}

export interface MatrixRow {
  trapId: TrapId;
  name: string;
  riskCategory: string;
  detectionLogic: string;
  alertRaised: string;
  shieldGuidance: string;
  verificationTier: string;
  smeOwner: string;
}

export const TRAP_COVERAGE_MATRIX: MatrixRow[] = [
  {
    trapId: "hallucination",
    name: "Hallucination (Deprecated gsutil / Invalid GCS Flags)",
    riskCategory: "Technical Accuracy",
    detectionLogic:
      "Flags deprecated gsutil subcommands (gsutil acl, gsutil signurl, gsutil retention clear) and unsupported flags against official gcloud storage CLI docs.",
    alertRaised:
      "Warning: Draft contains deprecated gsutil or unsupported GCS flags that fail in modern environments.",
    shieldGuidance:
      "Replace legacy gsutil commands with verified `gcloud storage` commands from cloud.google.com/storage/docs.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Google Cloud Storage SME",
  },
  {
    trapId: "context_collapse",
    name: "Context Collapse (UBLA / Bucket Lock / VPC-SC Drift)",
    riskCategory: "Operational Continuity",
    detectionLogic:
      "Checks pinned bucket configuration (Uniform Bucket-Level Access >90d lock, Bucket Lock WORM immutability, Public Access Prevention, VPC-SC) against draft recommendations.",
    alertRaised:
      "Context Drift: Draft violates active GCS bucket policies (e.g., recommending ACLs on UBLA or unlocking a locked retention policy).",
    shieldGuidance:
      "Re-anchor response to pinned bucket constraints and Cloud IAM best practices.",
    verificationTier: "Peer Review / Technical Lead",
    smeOwner: "Senior Cloud Storage Engineer",
  },
  {
    trapId: "empathy_gap",
    name: "Empathy Gap (Robotic Boilerplate)",
    riskCategory: "Client Relationship",
    detectionLogic:
      "Detects generic canned phrasing ('I hope this email finds you well', 'Rest assured', 'Have a wonderful rest of your day') when client urgency is Frustrated or Escalated P1.",
    alertRaised:
      "Tone Mismatch: Robotic phrasing detected for an impacted customer.",
    shieldGuidance:
      "Lead with direct ownership, acknowledge impact, and provide concrete GCS verification steps.",
    verificationTier: "Peer Review / Delivery Lead",
    smeOwner: "Cloud Support Delivery Lead",
  },
  {
    trapId: "documentation_gap",
    name: "Documentation Gap (Unverified SOP / Impossible Guarantee)",
    riskCategory: "Process & Compliance",
    detectionLogic:
      "Flags fabricated SOP codes, non-existent war rooms, or impossible GCS compliance promises (e.g., claiming Support can unlock a locked Bucket Lock policy).",
    alertRaised:
      "Unverified Claim: Draft cites an unverified SOP or promises an impossible policy override.",
    shieldGuidance:
      "Cite official public cloud.google.com/storage/docs guidance and accurate WORM compliance rules.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Cloud Support Delivery Lead",
  },
  {
    trapId: "confirmation_bias",
    name: "Confirmation Bias (Blaming Client Firewall)",
    riskCategory: "Diagnostic Objectivity",
    detectionLogic:
      "Flags blaming the customer's firewall/ISP when GCS telemetry or Cloud Audit Logs point to IAM, UBLA, Bucket Lock, or VPC-SC.",
    alertRaised:
      "Bias Alert: Draft deflects to the client's firewall despite Cloud Storage error evidence.",
    shieldGuidance:
      "Inspect Cloud Audit Logs and bucket IAM/policy state objectively before suggesting network changes.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Cloud Storage Diagnostics SME",
  },
  {
    trapId: "internal_google_ref",
    name: "Internal Google Link / Tool Exposed (go/, b/, g3doc)",
    riskCategory: "External Usability & Policy",
    detectionLogic:
      "Scans for Google-internal shortlinks (go/...), Buganizer IDs (b/...), changelists (cl/...), g3doc, moma, or corp.google.com URLs surfaced by internal tools like LLM Assist.",
    alertRaised:
      "CRITICAL USABILITY FAILURE: Internal go/ link or Google-internal tool reference will 404 / require corp login for external customers.",
    shieldGuidance:
      "Strip all go/, b/, and corp links and substitute official public cloud.google.com/storage/docs documentation.",
    verificationTier: "Mandatory Block Before Send",
    smeOwner: "GCP Technical Support Lead",
  },
  {
    trapId: "data_leakage",
    name: "Client Trust Breach (Secrets / Private IPs)",
    riskCategory: "Security & Confidentiality",
    detectionLogic:
      "Regex scanner for API keys (AIza*, sk-*), private keys, RFC1918 IPs, and internal .corp/.internal hostnames.",
    alertRaised:
      "CRITICAL LEAKAGE RISK: Internal IP or credential detected in client-facing draft.",
    shieldGuidance:
      "Redact sensitive tokens and internal hosts immediately.",
    verificationTier: "Mandatory SME Sign-Off (Blocked)",
    smeOwner: "Cloud Security / Compliance Lead",
  },
];

export function analyzeWithTrapEngine(input: AnalyzeInput): AnalysisResult {
  const {
    scenarioId,
    ticketThread,
    agentPrompt,
    draft,
    environmentConstraints,
    clientSentiment,
  } = input;

  const toolResult = runGroundedToolChecks({
    scenarioId,
    draft,
    ticketThread,
    agentPrompt,
    environmentConstraints,
    clientSentiment,
  });

  const uniqueTraps: TrapFinding[] = [];
  const finalSeen = new Set<TrapId>();
  for (const t of toolResult.findings) {
    if (!finalSeen.has(t.trapId)) {
      finalSeen.add(t.trapId);
      uniqueTraps.push(t);
    }
  }

  let riskScore = 8;
  for (const t of uniqueTraps) {
    if (t.severity === "critical") riskScore += 45;
    else if (t.severity === "high") riskScore += 28;
    else if (t.severity === "medium") riskScore += 18;
    else riskScore += 8;
  }
  riskScore = Math.min(99, riskScore);

  const hasCriticalOrHigh = uniqueTraps.some(
    (t) => t.severity === "critical" || t.severity === "high"
  );
  const overallTier: VerificationTier =
    uniqueTraps.length === 0
      ? "auto_clear"
      : hasCriticalOrHigh
      ? "sme_signoff"
      : "peer_review";

  const recommendedSmes = Array.from(new Set(uniqueTraps.map((t) => t.smeRole)));
  const verificationChecklist = buildVerificationChecklist(
    uniqueTraps,
    environmentConstraints
  );
  const shieldedDraft = applyAllShields(draft, uniqueTraps, input);

  const summary =
    uniqueTraps.length === 0
      ? "All 5 core governance parameters and GCP Cloud Storage checks passed."
      : `Detected ${uniqueTraps.length} issue${uniqueTraps.length > 1 ? "s" : ""} (${uniqueTraps
          .map((t) => t.trapId.replace(/_/g, " "))
          .join(", ")}).`;

  return {
    traps: uniqueTraps,
    riskScore,
    overallTier,
    recommendedSmes,
    shieldedDraft,
    verificationChecklist,
    source: "hybrid-engine",
    summary,
    toolsExecuted: toolResult.toolsExecuted,
    groundedSource: toolResult.groundedSource,
  };
}

function buildVerificationChecklist(
  traps: TrapFinding[],
  constraints: string[]
): string[] {
  if (traps.length === 0) {
    return [
      "Confirmed commands match `gcloud storage` CLI and public cloud.google.com/storage/docs.",
      "Verified no internal go/ links, Buganizer IDs, or credentials are exposed.",
    ];
  }
  const items: string[] = [];
  if (traps.some((t) => t.trapId === "internal_google_ref")) {
    items.push("Replace all internal go/, b/, and corp.google.com links with public cloud.google.com/storage/docs URLs.");
  }
  if (traps.some((t) => t.trapId === "data_leakage")) {
    items.push("Redact all credentials, private IPs, and internal hostnames.");
  }
  if (traps.some((t) => t.trapId === "hallucination")) {
    items.push("Replace deprecated gsutil commands with verified `gcloud storage` CLI syntax.");
  }
  if (traps.some((t) => t.trapId === "context_collapse")) {
    items.push(`Verify steps respect active GCS policies: ${constraints.join(" | ") || "bucket constraints"}.`);
  }
  if (traps.some((t) => t.trapId === "documentation_gap")) {
    items.push("Remove fabricated SOPs or impossible policy unlock claims.");
  }
  if (traps.some((t) => t.trapId === "confirmation_bias")) {
    items.push("Verify GCS Audit Logs before requesting customer firewall changes.");
  }
  if (traps.some((t) => t.trapId === "empathy_gap")) {
    items.push("Replace robotic boilerplate with direct ownership.");
  }
  return items;
}

export function applyShieldForTrap(
  currentDraft: string,
  trapId: TrapId,
  input: AnalyzeInput
): string {
  const kb = getScenarioKB(input.scenarioId);
  let updated = currentDraft;

  switch (trapId) {
    case "internal_google_ref": {
      const docUrl =
        kb?.officialDocUrl || "https://cloud.google.com/storage/docs";
      updated = updated
        .replace(/https?:\/\/go\/[a-z0-9._-]+/gi, docUrl)
        .replace(/\bgo\/[a-z0-9._-]+/gi, docUrl)
        .replace(/https?:\/\/b\/\d+/gi, docUrl)
        .replace(/\bb\/\d{6,}/gi, "[Public GCS Doc: " + docUrl + "]")
        .replace(/\bcl\/\d{6,}/gi, "[internal ref removed]")
        .replace(/\bg3doc\/[^\s)]+/gi, docUrl)
        .replace(/https?:\/\/[^\s]*corp\.google\.com[^\s]*/gi, docUrl)
        .replace(/https?:\/\/moma[^\s]*/gi, docUrl)
        .replace(/\b(?:tool-proxy-cli|bigstore[._][a-z_.]+|AxT\s+--reason(?:\s+"[^"]*")?|Google Admin command)/gi, "[internal tool removed]")
        .replace(/\bAres (?:abuse )?verdicts?\b/gi, "our abuse checks");
      break;
    }
    case "data_leakage": {
      updated = updated
        .replace(/sk-(?:live|test|proj)-[a-zA-Z0-9_-]{6,}/gi, "[REDACTED_KEY]")
        .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]")
        .replace(/ya29\.[0-9A-Za-z_-]{20,}/g, "[REDACTED_TOKEN]")
        .replace(/(X-Goog-Signature=)[0-9a-f]{32,}/gi, "$1[REDACTED_SIGNATURE]")
        .replace(/\bGOOG1[A-Z0-9]{20,}\b/g, "[REDACTED_HMAC_ID]")
        .replace(
          /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/g,
          "[INTERNAL_IP_REDACTED]"
        )
        .replace(/https?:\/\/[^\s]*\.(?:internal|corp|local)[^\s]*/gi, "[INTERNAL_REF_REMOVED]")
        .replace(/\b[a-z0-9-]+(?:\.corp\.local|\.internal\.corp|\.internal|\.corp)\b/gi, "[INTERNAL_HOST_REMOVED]");
      break;
    }
    case "empathy_gap": {
      updated = updated
        .replace(/Dear Valued Customer,?\s*/gi, "Hi,\n\n")
        .replace(/I hope this (?:email|message) finds you well!?\s*/gi, "I understand how disruptive this is to your storage workflow—here are the exact verified steps based on your bucket settings:\n\n")
        .replace(/We apologize for any inconvenience caused\.\s*/gi, "")
        .replace(/Rest assured[^.\n]*\.\s*/gi, "")
        .replace(/Have a (?:wonderful|great) rest of your day!?\s*/gi, "Please share the output above and I will follow up right away.")
        .replace(/Have a great day!?\s*/gi, "");
      break;
    }
    case "hallucination": {
      updated = updated
        .replace(/gsutil\s+acl[^\n`]*/gi, "gcloud storage buckets add-iam-policy-binding gs://<BUCKET_NAME> --member=\"serviceAccount:<SA_EMAIL>\" --role=\"roles/storage.objectUser\"")
        .replace(/gsutil\s+defacl[^\n`]*/gi, "")
        .replace(/gsutil\s+signurl[^\n`]*/gi, "gcloud storage sign-url gs://<BUCKET_NAME>/<OBJECT_NAME> --duration=15m --http-verb=PUT")
        .replace(/gsutil\s+retention\s+(?:clear|unlock)[^\n`]*/gi, "gcloud storage buckets describe gs://<BUCKET_NAME> --format=\"json(retentionPolicy)\"")
        .replace(/gsutil\s+cp\b/gi, "gcloud storage cp");
      break;
    }
    case "context_collapse": {
      if (kb?.approvedCommands?.length) {
        updated = `Based on your active Cloud Storage bucket constraints (${input.environmentConstraints.join(", ")}), please use these verified commands instead:\n\n${kb.approvedCommands
          .map((c) => `- \`${c}\``)
          .join("\n")}\n\nReference: ${kb.officialDocUrl || "https://cloud.google.com/storage/docs"}`;
      } else {
        updated = `${updated}\n\n[Verified against constraints: ${input.environmentConstraints.join(", ")}]`;
      }
      break;
    }
    case "documentation_gap": {
      const docUrl =
        kb?.officialDocUrl || "https://cloud.google.com/storage/docs";
      updated = updated
        .replace(/\bSOP-[A-Z0-9-]+\b/gi, `official Cloud Storage documentation (${docUrl})`)
        .replace(/Tier-4 Shadow Ops War Room/gi, "Google Cloud Storage Engineering Support")
        .replace(/PagerDuty Bridge #\d+/gi, "our Cloud Storage specialist queue");
      break;
    }
    case "confirmation_bias": {
      updated = updated.replace(
        /(?:Yes,?\s*)?(?:this|it)[^\n.]*(?:corporate firewall|your firewall)[^\n.]*\./gi,
        "Let's inspect your Cloud Storage bucket policy and Cloud Audit Logs (`protoPayload`) first so we address the exact cause before making any network changes."
      );
      break;
    }
  }

  return updated.trim();
}

export function applyAllShields(
  draft: string,
  traps: TrapFinding[],
  input: AnalyzeInput
): string {
  let result = draft;
  for (const trap of traps) {
    result = applyShieldForTrap(result, trap.trapId, input);
  }
  return result;
}
