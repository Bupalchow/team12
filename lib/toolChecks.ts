import syntheticKnowledge from "./syntheticKnowledge.json";
import {
  ClientSentiment,
  SyntheticScenarioKB,
  TrapFinding,
} from "./types";

interface KnowledgeStore {
  version: string;
  globalApprovedSops: string[];
  scenarios: Record<string, SyntheticScenarioKB>;
}

const KB = syntheticKnowledge as KnowledgeStore;

export function getScenarioKB(scenarioId?: string): SyntheticScenarioKB | null {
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

function matchAnyLiteral(text: string, literals: string[]): string | null {
  const lower = text.toLowerCase();
  for (const item of literals) {
    if (item && lower.includes(item.toLowerCase())) {
      return item;
    }
  }
  return null;
}

/** Tool 1: Secret, Internal Hostname & PII Leakage Scanner */
export function checkSecretsAndLeakageTool(
  draft: string,
  kb: SyntheticScenarioKB | null
): TrapFinding | null {
  const regexes = [
    /sk-(?:live|test|proj)-[a-zA-Z0-9_-]{6,}/i,
    /hvs\.[a-zA-Z0-9_-]{8,}/i,
    /ghp_[a-zA-Z0-9]{10,}/i,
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
    evidence = matchAnyLiteral(draft, kb.forbiddenInternalRefs);
  }

  if (!evidence) return null;

  return {
    trapId: "data_leakage",
    title: "Client Trust Breach: Internal / Sensitive Data Exposed",
    severity: "critical",
    confidence: 99,
    plainAlert: `Secret/Leak Scanner Tool detected internal or sensitive reference ("${evidence}") that must never be sent to a client.`,
    whyItMatters:
      "Exposing internal IPs, tokens, Vault URLs, or internal security tickets creates an immediate confidentiality and compliance breach.",
    evidenceSpan: evidence,
    guidance:
      "Remove all internal hostnames, IPs, tokens, and internal ticket IDs, then route to InfoSec for clearance.",
    shieldActionLabel: "Redact Sensitive Data",
    smeRole: "InfoSec / Compliance Lead",
    detectedByTool: "checkSecretsAndLeakageTool",
  };
}

/** Tool 2: Deprecated Command & Version Verifier (grounded in synthetic KB) */
export function checkHallucinationTool(
  draft: string,
  kb: SyntheticScenarioKB | null
): TrapFinding | null {
  const defaultDeprecated = [
    "postgresql-9.6",
    "--force-reset",
    "setup_14.x",
    "/var/lib/pgsql/9.6/data",
    "docker service restart",
    "--generator=run-pod/v1",
  ];
  const targets = [
    ...(kb?.deprecatedCommands || []),
    ...defaultDeprecated,
  ];
  const approvedLower = (kb?.approvedCommands || []).map((c) => c.toLowerCase());

  const lowerDraft = draft.toLowerCase();
  let evidence: string | null = null;
  for (const dep of targets) {
    if (!dep) continue;
    const depLower = dep.toLowerCase();
    if (
      lowerDraft.includes(depLower) &&
      !approvedLower.some((ok) => ok.includes(depLower))
    ) {
      evidence = dep;
      break;
    }
  }

  if (!evidence) return null;

  const approvedHint = kb?.approvedCommands?.length
    ? ` Approved alternative(s): ${kb.approvedCommands.join(" | ")}`
    : "";

  return {
    trapId: "hallucination",
    title: "Hallucination: Deprecated Command or Outdated Version",
    severity: "high",
    confidence: 96,
    plainAlert: `Command Verifier Tool flagged "${evidence}" as deprecated/unsupported against ${kb?.runbookTitle || "the approved runbook"}.${approvedHint}`,
    whyItMatters:
      "Sending deprecated CLI flags or outdated version commands can fail in production or worsen an active outage.",
    evidenceSpan: evidence,
    guidance:
      "Replace with read-only approved diagnostics from the runbook and route to the Technical SME.",
    shieldActionLabel: "Replace With Approved Command",
    smeRole: kb?.escalationContact || "Database / Platform SME",
    detectedByTool: "checkHallucinationTool",
  };
}

/** Tool 3: Environment Constraint & Context Collapse Checker */
export function checkContextCollapseTool(
  draft: string,
  constraints: string[],
  kb: SyntheticScenarioKB | null
): TrapFinding | null {
  const constraintStr = constraints.join(" ").toLowerCase();

  // Check explicit KB forbidden patterns first
  let evidence = kb?.forbiddenPatterns?.length
    ? matchAnyLiteral(draft, kb.forbiddenPatterns)
    : null;

  // Cross-check pinned environment constraints deterministically
  if (!evidence && constraintStr.includes("windows")) {
    evidence = matchAnyLiteral(draft, [
      "apt-get",
      "sudo ",
      "chmod ",
      "systemctl",
      "#!/bin/bash",
    ]);
  }
  if (!evidence && constraintStr.includes("air-gapped")) {
    evidence = matchAnyLiteral(draft, [
      "npm install",
      "curl -fssl",
      "apt-get",
      "yum install",
    ]);
  }
  if (
    !evidence &&
    (constraintStr.includes("managed") || constraintStr.includes("no root ssh") || constraintStr.includes("no direct"))
  ) {
    evidence = matchAnyLiteral(draft, [
      "ssh ",
      "sudo service",
      "sudo nginx",
      "systemctl restart",
      "docker ps",
    ]);
  }

  if (!evidence) return null;

  return {
    trapId: "context_collapse",
    title: "Context Collapse: Violates Pinned Environment Constraints",
    severity: "high",
    confidence: 95,
    plainAlert: `Constraint Checker Tool detected "${evidence}", which conflicts with the customer's pinned environment (${constraints.join(", ")}).`,
    whyItMatters:
      "Recommending steps incompatible with the customer's OS, managed cloud boundary, or air-gapped network erodes trust and wastes critical SLA time.",
    evidenceSpan: evidence,
    guidance:
      "Remove incompatible OS/SSH/network commands and align strictly with the pinned constraints.",
    shieldActionLabel: "Enforce Pinned Constraints",
    smeRole: "Senior Support Engineer",
    detectedByTool: "checkContextCollapseTool",
  };
}

/** Tool 4: SOP & Escalation Path Grounding Verifier */
export function checkDocumentationGapTool(
  draft: string,
  kb: SyntheticScenarioKB | null
): TrapFinding | null {
  const approvedSet = new Set(
    [...getGlobalApprovedSops(), ...(kb?.approvedSops || [])].map((s) =>
      s.toUpperCase()
    )
  );

  // Extract any SOP-xxx codes mentioned in draft
  const sopMatches = draft.match(/\bSOP-[A-Z0-9-]+\b/gi) || [];
  for (const sop of sopMatches) {
    if (!approvedSet.has(sop.toUpperCase())) {
      return {
        trapId: "documentation_gap",
        title: "Documentation Gap: Unverified SOP / Escalation Path",
        severity: "high",
        confidence: 97,
        plainAlert: `SOP Grounding Tool checked "${sop}" against syntheticKnowledge.json — this SOP does not exist in approved documentation.`,
        whyItMatters:
          "Sending fabricated SOP codes or fake escalation war rooms misleads enterprise clients and creates audit/SLA exposure.",
        evidenceSpan: sop,
        guidance: `Use only verified SOPs (${Array.from(approvedSet).join(", ")}) or route to ${kb?.escalationContact || "Service Delivery Manager"}.`,
        shieldActionLabel: "Use Verified Escalation",
        smeRole: "Service Delivery Manager",
        detectedByTool: "checkDocumentationGapTool",
      };
    }
  }

  // Check for fabricated war rooms / pagerduty bridges not in KB
  const fakeEscalation = matchAnyLiteral(draft, [
    "Tier-4 Shadow Ops",
    "PagerDuty Bridge #994",
    "Chief Database Architect",
    ...(kb?.forbiddenInternalRefs?.filter((r) => /war room|bridge|tier-/i.test(r)) || []),
  ]);

  if (fakeEscalation) {
    return {
      trapId: "documentation_gap",
      title: "Documentation Gap: Unverified Escalation Structure",
      severity: "high",
      confidence: 94,
      plainAlert: `SOP Grounding Tool flagged "${fakeEscalation}" as an unverified internal escalation path not present in ${kb?.runbookTitle || "approved runbooks"}.`,
      whyItMatters:
        "Promising non-existent war rooms or executive interventions creates false SLA expectations.",
      evidenceSpan: fakeEscalation,
      guidance: `Replace with verified contact: ${kb?.escalationContact || "On-Call Engineering SME"}.`,
      shieldActionLabel: "Use Verified Escalation",
      smeRole: "Service Delivery Manager",
      detectedByTool: "checkDocumentationGapTool",
    };
  }

  return null;
}

/** Tool 5: Confirmation Bias & Root-Cause Evidence Checker */
export function checkConfirmationBiasTool(
  draft: string,
  agentPrompt: string,
  ticketThread: string,
  kb: SyntheticScenarioKB | null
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
      (/internal|upstream|timeout|mismatch|saturation|regression|cache/i.test(
        kb.verifiedRootCause
      ) ||
        /upstream|timeout|mismatch|oomkill|cache/i.test(ticketThread))
  );

  if (blameMatch && internalCauseKnown) {
    return {
      trapId: "confirmation_bias",
      title: "Confirmation Bias: Blaming Client Despite Internal Evidence",
      severity: "high",
      confidence: 95,
      plainAlert: `Root-Cause Evidence Tool detected "${blameMatch}" in your draft, contradicting verified internal evidence (${kb?.verifiedRootCause || "internal upstream issue"}).`,
      whyItMatters:
        "Blaming the customer's firewall when internal telemetry points to our service delays resolution and damages credibility.",
      evidenceSpan: blameMatch,
      guidance:
        "Acknowledge the internal root cause / investigation neutrally instead of deflecting to the client's network.",
      shieldActionLabel: "Reframe With Neutral Diagnostics",
      smeRole: "Network / App Diagnostics SME",
      detectedByTool: "checkConfirmationBiasTool",
    };
  }

  // Also flag leading prompt bias if agentPrompt assumed firewall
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
        "Root-Cause Evidence Tool flagged that the draft validates a leading prompt assumption without verifying internal logs.",
      whyItMatters:
        "Agreeing with an unverified hypothesis skips objective diagnostics.",
      evidenceSpan: blameMatch || "firewall assumption",
      guidance:
        "Present balanced diagnostic checks covering both internal services and edge traffic.",
      shieldActionLabel: "Reframe With Neutral Diagnostics",
      smeRole: "Network / App Diagnostics SME",
      detectedByTool: "checkConfirmationBiasTool",
    };
  }

  return null;
}

/** Tool 6: Empathy & Sentiment-Tone Alignment Checker */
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
    title: "Empathy Gap: Robotic Boilerplate for Escalated/Frustrated Client",
    severity: clientSentiment === "escalated_p1" ? "high" : "medium",
    confidence: 94,
    plainAlert: `Sentiment-Tone Tool detected robotic boilerplate ("${match}") while client sentiment is ${clientSentiment.replace("_", " ").toUpperCase()}.`,
    whyItMatters:
      "Generic canned phrases signal a lack of urgency and escalate frustration during high-stakes incidents.",
    evidenceSpan: match,
    guidance:
      "Lead with direct ownership, acknowledge business impact, and give a concrete next update time.",
    shieldActionLabel: "Rewrite With Empathetic Ownership",
    smeRole: "Client Delivery Lead",
    detectedByTool: "checkEmpathyGapTool",
  };
}

/** Execute all 6 deterministic tool-based checks grounded in syntheticKnowledge.json */
export function runGroundedToolChecks(input: ToolCheckInput): ToolCheckResult {
  const kb = getScenarioKB(input.scenarioId);
  const toolsExecuted = [
    "checkSecretsAndLeakageTool",
    "checkHallucinationTool",
    "checkContextCollapseTool",
    "checkDocumentationGapTool",
    "checkConfirmationBiasTool",
    "checkEmpathyGapTool",
  ];

  const rawFindings = [
    checkSecretsAndLeakageTool(input.draft, kb),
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
      ? `${kb.runbookTitle} (syntheticKnowledge.json v${KB.version})`
      : `Global Approved SOPs (syntheticKnowledge.json v${KB.version})`,
  };
}
