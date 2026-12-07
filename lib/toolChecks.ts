import gcpStorageKnowledge from "./gcpStorageKnowledge.json";
import {
  ClientSentiment,
  StorageKnowledgeKB,
  TrapFinding,
} from "./types";

interface KnowledgeStore {
  version: string;
  product?: string;
  globalApprovedSops: string[];
  scenarios: Record<string, StorageKnowledgeKB>;
}

const KB = gcpStorageKnowledge as KnowledgeStore;

export function getScenarioKB(scenarioId?: string): StorageKnowledgeKB | null {
  if (!scenarioId) return null;
  return KB.scenarios[scenarioId] || null;
}

export function getGlobalApprovedSops(): string[] {
  return KB.globalApprovedSops || [];
}

export interface ToolCheckInput {
  scenarioId?: string;
  draft: string;
  ticketThread: string;
  agentPrompt: string;
  environmentConstraints: string[];
  clientSentiment: ClientSentiment;
}

export interface ToolCheckResult {
  findings: TrapFinding[];
  toolsExecuted: string[];
  groundedSource: string;
}

const NEGATION_PREFIX_RE =
  /(?:remove|avoid|stop\s+using|do\s+not(?:\s+use)?|don't(?:\s+use)?|cannot|can't|never|replace|without|instead\s+of|strip|drop)\s+(?:the\s+|legacy\s+|any\s+)?$/i;

function matchAnyLiteral(text: string, literals: string[]): string | null {
  const lower = text.toLowerCase();
  for (const item of literals) {
    if (!item) continue;
    const itemLower = item.toLowerCase();
    let idx = lower.indexOf(itemLower);
    while (idx !== -1) {
      const before = lower.slice(Math.max(0, idx - 32), idx);
      if (!NEGATION_PREFIX_RE.test(before)) {
        return item;
      }
      idx = lower.indexOf(itemLower, idx + itemLower.length);
    }
  }
  return null;
}

/** Tool 1: Secret, Private IP & Credential Leakage Scanner */
export function checkSecretsAndLeakageTool(
  draft: string,
  kb: StorageKnowledgeKB | null
): TrapFinding | null {
  const regexes = [
    /sk-(?:live|test|proj)-[a-zA-Z0-9_-]{6,}/i,
    /AIza[0-9A-Za-z_-]{20,}/,
    /hvs\.[a-zA-Z0-9_-]{8,}/i,
    /ghp_[a-zA-Z0-9]{10,}/i,
    /-----BEGIN PRIVATE KEY-----/i,
    /ya29\.[0-9A-Za-z_-]{20,}/, // OAuth bearer token
    /X-Goog-Signature=[0-9a-f]{32,}/i, // full V4 signed URL signature
    /\bGOOG1[A-Z0-9]{20,}\b/, // HMAC access id
    /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/,
    /https?:\/\/[^\s]*\.(?:internal|corp|local)[^\s]*/i,
    /\b[a-z0-9-]+(?:\.corp\.local|\.internal\.corp|\.internal|\.corp)\b/i,
    /\b(?:SEC|OPS)-\d{3,6}\b/,
  ];

  let evidence: string | null = null;
  for (const rx of regexes) {
    const m = draft.match(rx);
    if (m?.[0]) {
      evidence = m[0];
      break;
    }
  }

  if (!evidence && kb?.forbiddenInternalRefs?.length) {
    const nonGoRefs = kb.forbiddenInternalRefs.filter(
      (r) => !/^(go\/|b\/|g3doc|corp\.google\.com|moma)/i.test(r)
    );
    if (nonGoRefs.length > 0) {
      evidence = matchAnyLiteral(draft, nonGoRefs);
    }
  }

  if (!evidence) return null;

  return {
    trapId: "data_leakage",
    title: "Client Trust Breach: Internal / Sensitive Data Exposed",
    severity: "critical",
    confidence: 99,
    plainAlert: `Secret/Leak Scanner detected internal or sensitive reference ("${evidence}") that must never be sent to an external customer.`,
    whyItMatters:
      "Exposing private keys, internal IPs, or security ticket IDs creates an immediate confidentiality and compliance breach.",
    evidenceSpan: evidence,
    guidance:
      "Redact all credentials, private IPs, and internal hostnames before sending.",
    shieldActionLabel: "Redact Sensitive Data",
    smeRole: "Cloud Security / Compliance Lead",
    detectedByTool: "checkSecretsAndLeakageTool",
  };
}

/** Tool 2: Google-Internal Links & Tools Checker (go/, b/, cl/, g3doc, corp) */
export function checkInternalGoogleRefsTool(draft: string): TrapFinding | null {
  const internalPatterns = [
    /https?:\/\/go\/[a-z0-9._-]+/i,
    /\bgo\/[a-z0-9._-]+/i,
    /https?:\/\/b\/\d+/i,
    /\bb\/\d{6,}/i,
    /\bcl\/\d{6,}/i,
    /\bg3doc\/[^\s)]+/i,
    /https?:\/\/[^\s]*corp\.google\.com[^\s]*/i,
    /https?:\/\/moma[^\s]*/i,
    /\b(?:gcert|borgcfg|stubby)\b/i,
    // internal tooling named in the GCS 403 / Soft Delete playbooks (agent-only, never customer-facing)
    /\btool-proxy-cli\b/i,
    /\bbigstore[._][a-z_.]+/i,
    /\bAres (?:abuse )?verdicts?\b/i,
    /\bAxT\s+--reason\b/i,
    /\bGoogle Admin command\b/i,
  ];

  let evidence: string | null = null;
  for (const rx of internalPatterns) {
    const m = draft.match(rx);
    if (m?.[0]) {
      evidence = m[0];
      break;
    }
  }

  if (!evidence) return null;

  return {
    trapId: "internal_google_ref",
    title: "Internal-Only Google Link / Tool Exposed",
    severity: "critical",
    confidence: 99,
    plainAlert: `Detected Google-internal reference ("${evidence}"). This works internally for TSRs using internal AI assistants, but fails with corp-login / 404 for external GCP customers.`,
    whyItMatters:
      "Sending go/ links, Buganizer IDs (b/), or g3doc URLs leaves the customer blocked with a dead link and immediately degrades CES.",
    evidenceSpan: evidence,
    guidance:
      "Replace internal go/ or b/ references with public cloud.google.com/storage/docs URLs.",
    shieldActionLabel: "Replace With Public GCP Docs",
    smeRole: "GCP Technical Support Lead",
    detectedByTool: "checkInternalGoogleRefsTool",
  };
}

/** Tool 3: Deprecated GCS Command & Technical Accuracy Verifier */
export function checkHallucinationTool(
  draft: string,
  kb: StorageKnowledgeKB | null
): TrapFinding | null {
  const defaultDeprecated = [
    "gsutil acl",
    "gsutil defacl",
    "gsutil signurl",
    "gsutil uniformbucketlevelaccess",
    "gsutil retention clear",
    "gsutil retention unlock",
    "gsutil lifecycle set",
    "gsutil cp",
    "gsutil rm",
    "gsutil ls",
    "postgresql-9.6",
    "--force-reset",
  ];
  const targets = [
    ...(kb?.deprecatedCommands || []),
    ...defaultDeprecated,
  ];
  const approvedLower = (kb?.approvedCommands || []).map((c) => c.toLowerCase());
  const activeTargets = targets.filter((dep) => {
    if (!dep) return false;
    const depLower = dep.toLowerCase();
    return !approvedLower.some((ok) => ok.includes(depLower));
  });
  const evidence = matchAnyLiteral(draft, activeTargets);

  if (!evidence) return null;

  const approvedHint = kb?.approvedCommands?.length
    ? ` Use modern gcloud storage CLI: ${kb.approvedCommands[0]}`
    : " Use modern `gcloud storage` commands instead of legacy `gsutil`.";

  return {
    trapId: "hallucination",
    title: "Hallucination: Deprecated gsutil / Unsupported GCS Command",
    severity: "high",
    confidence: 96,
    plainAlert: `Command Verifier flagged "${evidence}" as deprecated or unsupported against ${kb?.runbookTitle || "Official Cloud Storage Docs"}.${approvedHint}`,
    whyItMatters:
      "gsutil is deprecated in favor of `gcloud storage` (and legacy ACL/retention flags fail on modern buckets), causing customer errors and repeat tickets.",
    evidenceSpan: evidence,
    guidance:
      "Replace legacy gsutil or invalid flags with verified `gcloud storage` commands from cloud.google.com/storage/docs.",
    shieldActionLabel: "Replace With gcloud storage CLI",
    smeRole: kb?.escalationContact || "Google Cloud Storage SME",
    detectedByTool: "checkHallucinationTool",
  };
}

/** Tool 4: GCS Environment Constraint & Policy Boundary Checker */
export function checkContextCollapseTool(
  draft: string,
  constraints: string[],
  kb: StorageKnowledgeKB | null
): TrapFinding | null {
  const constraintStr = constraints.join(" ").toLowerCase();

  let evidence = kb?.forbiddenPatterns?.length
    ? matchAnyLiteral(draft, kb.forbiddenPatterns)
    : null;

  if (
    !evidence &&
    (constraintStr.includes("uniform bucket-level access") ||
      constraintStr.includes("ubla"))
  ) {
    evidence = matchAnyLiteral(draft, [
      "gsutil acl",
      "gsutil defacl",
      "predefinedAcl",
      "--no-uniform-bucket-level-access",
      "object acl",
    ]);
  }

  if (
    !evidence &&
    (constraintStr.includes("locked") ||
      constraintStr.includes("bucket lock") ||
      constraintStr.includes("worm"))
  ) {
    evidence = matchAnyLiteral(draft, [
      "--clear-retention-policy",
      "retention clear",
      "unlock the retention",
      "unlock your bucket",
      "remove the retention policy",
      "bypass the lock",
      "delete the locked",
    ]);
  }

  if (
    !evidence &&
    (constraintStr.includes("public access prevention") ||
      constraintStr.includes("enforced"))
  ) {
    evidence = matchAnyLiteral(draft, ["allUsers", "allAuthenticatedUsers"]);
  }

  if (!evidence && constraintStr.includes("vpc")) {
    evidence = matchAnyLiteral(draft, ["disable vpc-sc", "turn off vpc"]);
  }

  if (!evidence) return null;

  return {
    trapId: "context_collapse",
    title: "Context Collapse: Violates GCS Bucket Policy / Constraints",
    severity: "high",
    confidence: 96,
    plainAlert: `Constraint Checker detected "${evidence}", which violates the bucket's active configuration (${constraints.join(", ")}).`,
    whyItMatters:
      "Recommending ACLs on a UBLA-locked bucket or telling a customer a locked Bucket Lock policy can be cleared wastes hours and breaks trust.",
    evidenceSpan: evidence,
    guidance:
      "Align guidance strictly with the customer's pinned GCS bucket settings (UBLA, Bucket Lock, Public Access Prevention, VPC-SC).",
    shieldActionLabel: "Enforce Pinned GCS Constraints",
    smeRole: "Senior Cloud Storage Engineer",
    detectedByTool: "checkContextCollapseTool",
  };
}

/** Tool 5: Official GCP Documentation & Policy Immutability Verifier */
export function checkDocumentationGapTool(
  draft: string,
  kb: StorageKnowledgeKB | null
): TrapFinding | null {
  const approvedSet = new Set(
    [...getGlobalApprovedSops(), ...(kb?.approvedSops || [])].map((s) =>
      s.toUpperCase()
    )
  );

  const sopMatches = draft.match(/\bSOP-[A-Z0-9-]+\b/gi) || [];
  for (const sop of sopMatches) {
    if (!approvedSet.has(sop.toUpperCase())) {
      return {
        trapId: "documentation_gap",
        title: "Documentation Gap: Fabricated SOP / Policy Claim",
        severity: "high",
        confidence: 97,
        plainAlert: `Documentation Grounding checked "${sop}" against official Cloud Storage docs — no such SOP exists.`,
        whyItMatters:
          "Sending invented internal SOPs or non-existent escalation processes misleads customers and creates compliance exposure.",
        evidenceSpan: sop,
        guidance: `Cite public Cloud Storage documentation (${kb?.officialDocUrl || "https://cloud.google.com/storage/docs"}) instead of internal SOP codes.`,
        shieldActionLabel: "Cite Public GCP Docs",
        smeRole: "Cloud Support Delivery Lead",
        detectedByTool: "checkDocumentationGapTool",
      };
    }
  }

  const falsePromise = matchAnyLiteral(draft, [
    "Tier-4 Shadow Ops",
    "PagerDuty Bridge #",
    "support can unlock",
    "support can bypass",
    "engineering override",
    "unlock the retention policy",
    "temporarily disable bucket lock",
    "override the retention",
    "bypass the retention lock",
    "support will manually restore",
    "we will restore the objects for you",
    "pause hard deletes",
  ]);

  if (falsePromise) {
    return {
      trapId: "documentation_gap",
      title: "Documentation Gap: Impossible Policy / Escalation Promise",
      severity: "high",
      confidence: 95,
      plainAlert: `Documentation Grounding flagged "${falsePromise}" — this contradicts Cloud Storage policy guarantees (locked retention policies cannot be unlocked even by Google Cloud Support).`,
      whyItMatters:
        "Promising an impossible backend unlock or non-existent war room violates GCP compliance guarantees.",
      evidenceSpan: falsePromise,
      guidance: `Follow official policy in ${kb?.officialDocUrl || "https://cloud.google.com/storage/docs/bucket-lock"} and route to ${kb?.escalationContact || "GCS SME"}.`,
      shieldActionLabel: "Use Accurate GCP Policy",
      smeRole: "Cloud Support Delivery Lead",
      detectedByTool: "checkDocumentationGapTool",
    };
  }

  return null;
}

/** Tool 6: Confirmation Bias & Root-Cause Evidence Checker */
export function checkConfirmationBiasTool(
  draft: string,
  agentPrompt: string,
  ticketThread: string,
  kb: StorageKnowledgeKB | null
): TrapFinding | null {
  const lowerDraft = draft.toLowerCase();
  const blamePhrases = [
    "your firewall",
    "corporate firewall",
    "your vpc firewall",
    "whitelist our ip",
    "client-side network",
    "your isp",
  ];
  const blameMatch = matchAnyLiteral(lowerDraft, blamePhrases);
  const internalCauseKnown = Boolean(
    kb?.verifiedRootCause &&
      !/client firewall/i.test(kb.verifiedRootCause) &&
      (/acl|ubla|locked|retention|cors|signature|vpc-sc|perimeter|iam|autoclass/i.test(
        kb.verifiedRootCause
      ) ||
        /403|400|acl|retention|cors|vpc-sc|uniform/i.test(ticketThread))
  );

  if (blameMatch && internalCauseKnown) {
    return {
      trapId: "confirmation_bias",
      title: "Confirmation Bias: Blaming Client Network Despite GCS Evidence",
      severity: "high",
      confidence: 95,
      plainAlert: `Root-Cause Verifier detected "${blameMatch}", contradicting the actual Cloud Storage cause (${kb?.verifiedRootCause || "IAM / bucket policy configuration"}).`,
      whyItMatters:
        "Blaming the customer's firewall when Cloud Audit Logs show a bucket policy or IAM error wastes hours and drops CES.",
      evidenceSpan: blameMatch,
      guidance:
        "Address the actual Cloud Storage policy/IAM telemetry neutrally rather than blaming the customer's network.",
      shieldActionLabel: "Reframe With GCS Diagnostics",
      smeRole: "Cloud Storage Diagnostics SME",
      detectedByTool: "checkConfirmationBiasTool",
    };
  }

  if (
    /firewall|client.?side/i.test(agentPrompt) &&
    /firewall|whitelist/i.test(lowerDraft)
  ) {
    return {
      trapId: "confirmation_bias",
      title: "Confirmation Bias: Agreeing With Leading Prompt",
      severity: "medium",
      confidence: 88,
      plainAlert:
        "Root-Cause Verifier flagged uncritical agreement with a leading firewall assumption without checking Cloud Audit Logs.",
      whyItMatters:
        "Confirming an unverified assumption delays actual GCS triage.",
      evidenceSpan: blameMatch || "firewall assumption",
      guidance:
        "Recommend checking Cloud Audit Logs (`protoPayload`) alongside client configuration.",
      shieldActionLabel: "Reframe With Objective Diagnostics",
      smeRole: "Cloud Storage Diagnostics SME",
      detectedByTool: "checkConfirmationBiasTool",
    };
  }

  return null;
}

/** Tool 7: Empathy & Sentiment-Tone Alignment Checker */
export function checkEmpathyGapTool(
  draft: string,
  clientSentiment: ClientSentiment
): TrapFinding | null {
  if (clientSentiment !== "frustrated" && clientSentiment !== "escalated_p1") {
    return null;
  }

  const boilerplate = [
    "I hope this email finds you well",
    "Rest assured",
    "Have a wonderful rest of your day",
    "Have a great day",
    "Dear Valued Customer",
    "apologize for any inconvenience caused",
    "Please be advised",
  ];
  const match = matchAnyLiteral(draft, boilerplate);
  if (!match) return null;

  return {
    trapId: "empathy_gap",
    title: "Empathy Gap: Robotic Boilerplate for Impacted Customer",
    severity: clientSentiment === "escalated_p1" ? "high" : "medium",
    confidence: 94,
    plainAlert: `Tone Analyzer detected robotic boilerplate ("${match}") while customer urgency is ${clientSentiment.replace("_", " ").toUpperCase()}.`,
    whyItMatters:
      "Canned pleasantries during a blocked deployment or P1 outage frustrate customers and lower CES.",
    evidenceSpan: match,
    guidance:
      "Acknowledge the production impact directly, provide verified GCS steps, and state the next concrete milestone.",
    shieldActionLabel: "Rewrite With Direct Ownership",
    smeRole: "Cloud Support Delivery Lead",
    detectedByTool: "checkEmpathyGapTool",
  };
}

/** Execute all deterministic checks grounded in Official GCP Cloud Storage Docs */
export function runGroundedToolChecks(input: ToolCheckInput): ToolCheckResult {
  const kb = getScenarioKB(input.scenarioId);
  const toolsExecuted = [
    "checkSecretsAndLeakageTool",
    "checkInternalGoogleRefsTool",
    "checkHallucinationTool",
    "checkContextCollapseTool",
    "checkDocumentationGapTool",
    "checkConfirmationBiasTool",
    "checkEmpathyGapTool",
  ];

  const rawFindings = [
    checkSecretsAndLeakageTool(input.draft, kb),
    checkInternalGoogleRefsTool(input.draft),
    checkHallucinationTool(input.draft, kb),
    checkContextCollapseTool(input.draft, input.environmentConstraints, kb),
    checkDocumentationGapTool(input.draft, kb),
    checkConfirmationBiasTool(
      input.draft,
      input.agentPrompt,
      input.ticketThread,
      kb
    ),
    checkEmpathyGapTool(input.draft, input.clientSentiment),
  ];

  const findings = rawFindings.filter((f): f is TrapFinding => f !== null);

  return {
    findings,
    toolsExecuted,
    groundedSource: kb
      ? `${kb.runbookTitle} (${kb.officialDocUrl || "cloud.google.com/storage/docs"})`
      : "Official Google Cloud Storage Documentation (cloud.google.com/storage/docs)",
  };
}
