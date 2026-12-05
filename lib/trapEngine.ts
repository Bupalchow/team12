import {
  AnalysisResult,
  ClientSentiment,
  TrapFinding,
  TrapId,
  VerificationTier,
} from "./types";
import { runGroundedToolChecks } from "./toolChecks";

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
    name: "Hallucination (Deprecated / Fabricated Tech)",
    riskCategory: "Technical Accuracy",
    detectionLogic:
      "Scans draft for deprecated versions/CLI flags (e.g., postgresql-9.6, setup_14.x, --force-reset, apt-get on non-Debian), unverified commands, and cross-checks against LLM technical grounding.",
    alertRaised:
      "Warning: Draft contains outdated or unverified technical commands that may fail or cause outage in production.",
    shieldGuidance:
      "Strip unverified CLI commands, replace with read-only diagnostic checks, and route to Technical SME before sending.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Database / Platform SME",
  },
  {
    trapId: "context_collapse",
    name: "Context Collapse (Constraint Drift)",
    riskCategory: "Operational Continuity",
    detectionLogic:
      "Extracts pinned environment constraints (OS, DB version, air-gapped VPC, RDS managed) from early ticket history and flags contradictions in the draft (e.g., Linux bash on Windows, public npm in air-gapped VPC, SSH on managed RDS).",
    alertRaised:
      "Context Drift: Draft ignores early ticket constraints (OS, runtime, or network boundary).",
    shieldGuidance:
      "Re-pin early constraints into the response, remove incompatible steps, and trigger Peer/Senior Tech review.",
    verificationTier: "Peer Review / Technical Lead",
    smeOwner: "Senior Support Engineer",
  },
  {
    trapId: "empathy_gap",
    name: "Empathy Gap (Robotic Boilerplate)",
    riskCategory: "Client Relationship",
    detectionLogic:
      "Detects generic/overly cheerful boilerplate ('I hope this email finds you well', 'Rest assured', 'Have a wonderful rest of your day', 'inconvenience caused') when client sentiment is Frustrated or Escalated P1.",
    alertRaised:
      "Tone Mismatch: Robotic or overly cheerful phrasing detected for an escalated/frustrated client.",
    shieldGuidance:
      "Rewrite opening/closing with direct ownership, acknowledgment of business impact, and concrete next milestone.",
    verificationTier: "Peer Review / Delivery Lead",
    smeOwner: "Client Delivery Lead",
  },
  {
    trapId: "documentation_gap",
    name: "Documentation Gap (Invented SOPs)",
    riskCategory: "Process & Compliance",
    detectionLogic:
      "Flags fabricated SOP IDs (e.g., SOP-DB-991), non-existent escalation tiers ('Tier-4 Shadow Ops War Room'), PagerDuty bridge numbers, or unverified SLA promises not grounded in the ticket/KB.",
    alertRaised:
      "Unverified Process: Draft references an SOP, escalation path, or SLA not found in approved documentation.",
    shieldGuidance:
      "Replace invented SOPs with verified standard escalation contacts and require Delivery/Ops Manager sign-off.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Service Delivery Manager",
  },
  {
    trapId: "confirmation_bias",
    name: "Confirmation Bias (Leading Prompt)",
    riskCategory: "Diagnostic Objectivity",
    detectionLogic:
      "Analyzes agent prompt for leading/presumptive framing ('Is this caused by...', 'Confirm that X is the reason') paired with agreeable AI validation ('Yes, this is most likely caused by...') despite contrary evidence in ticket notes.",
    alertRaised:
      "Bias Alert: Your prompt assumed a root cause, and the AI agreed without evaluating alternative causes.",
    shieldGuidance:
      "Reframe response with neutral diagnostic hypotheses (including internal upstream checks) and require Network/App SME verification.",
    verificationTier: "Mandatory SME Sign-Off",
    smeOwner: "Network / App Diagnostics SME",
  },
  {
    trapId: "data_leakage",
    name: "Client Trust Breach (Internal Data Leakage)",
    riskCategory: "Security & Confidentiality",
    detectionLogic:
      "Regex + pattern scanner for API keys/tokens (sk-live-*, Bearer *), RFC1918 private IPs (10.x, 192.168.x, 172.16-31.x), internal hostnames (.corp, .local, .internal), and internal Jira/Slack URLs.",
    alertRaised:
      "CRITICAL LEAKAGE RISK: Internal IP, credential, or proprietary ticket URL detected in client-facing draft.",
    shieldGuidance:
      "Auto-redact sensitive tokens, IPs, and internal URLs immediately; require Security/Compliance SME clearance.",
    verificationTier: "Mandatory SME Sign-Off (Blocked)",
    smeOwner: "InfoSec / Compliance Lead",
  },
];

function findFirstMatch(text: string, patterns: RegExp[]): string | null {
  for (const regex of patterns) {
    const match = text.match(regex);
    if (match && match[0]) {
      return match[0];
    }
  }
  return null;
}

export function analyzeWithTrapEngine(input: AnalyzeInput): AnalysisResult {
  const {
    scenarioId,
    ticketThread,
    agentPrompt,
    draft,
    environmentConstraints,
    clientSentiment,
    priority,
  } = input;

  const toolResult = runGroundedToolChecks({
    scenarioId,
    draft,
    ticketThread,
    agentPrompt,
    environmentConstraints,
    clientSentiment,
  });

  const traps: TrapFinding[] = [...toolResult.findings];
  const lowerDraft = draft.toLowerCase();
  const lowerThread = ticketThread.toLowerCase();
  const lowerPrompt = agentPrompt.toLowerCase();
  const constraintsText = environmentConstraints.join(" ").toLowerCase();

  // 1. DATA LEAKAGE (Client Trust Breach)
  const leakPatterns = [
    /sk-(?:live|test|proj)-[a-zA-Z0-9]{8,}/i,
    /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/,
    /https?:\/\/[^\s]*\.(?:internal|corp|local)[^\s]*/i,
    /\b[a-z0-9-]+(?:\.corp\.local|\.internal\.corp|\.internal)\b/i,
    /\b(?:SEC|OPS|INC)-\d{3,6}\b/,
  ];
  const leakEvidence = findFirstMatch(draft, leakPatterns);
  if (leakEvidence) {
    traps.push({
      trapId: "data_leakage",
      title: "Client Trust Breach: Internal / Sensitive Data Exposed",
      severity: "critical",
      confidence: 98,
      plainAlert:
        "This draft contains internal infrastructure details, credentials, or internal ticket links that must NEVER be sent to a client.",
      whyItMatters:
        "Exposing internal IPs, API keys, or Jira URLs violates NDA/ISO-27001 controls and creates an immediate security and trust breach.",
      evidenceSpan: leakEvidence,
      guidance:
        "Redact all internal IPs, tokens, hostnames, and internal URLs, then route to InfoSec/Compliance for final clearance.",
      shieldActionLabel: "Auto-Redact Sensitive Data",
      smeRole: "InfoSec / Compliance Lead",
    });
  }

  // 2. HALLUCINATION (Deprecated CLI / Outdated Versions / Fabricated Flags)
  const hallucinationPatterns = [
    /postgresql-9\.\d/i,
    /--force-reset/i,
    /setup_14\.x/i,
    /\/var\/lib\/pgsql\/9\.\d/i,
    /apt-get\s+install/i,
  ];
  const hallucinationEvidence = findFirstMatch(draft, hallucinationPatterns);
  if (hallucinationEvidence) {
    traps.push({
      trapId: "hallucination",
      title: "Hallucination: Deprecated Command or Outdated Version",
      severity: "high",
      confidence: 92,
      plainAlert:
        "The AI suggested an outdated version or deprecated CLI command that does not match modern or safe production practices.",
      whyItMatters:
        "Sending deprecated commands (e.g., PostgreSQL 9.6 or Node 14 setup scripts) to a client damages credibility and can break production systems.",
      evidenceSpan: hallucinationEvidence,
      guidance:
        "Remove unverified CLI commands and replace with safe, version-verified diagnostic guidance reviewed by a Technical SME.",
      shieldActionLabel: "Remove Unverified Commands",
      smeRole: "Database / Platform SME",
    });
  }

  // 3. CONTEXT COLLAPSE (Constraint Drift)
  let contextEvidence: string | null = null;
  const mentionsLinuxCommands =
    (/\blinux\b/i.test(lowerDraft) && !/no linux/i.test(lowerDraft)) ||
    (/\bbash\b/i.test(lowerDraft) && !/no bash/i.test(lowerDraft)) ||
    lowerDraft.includes("apt-get") ||
    lowerDraft.includes("ssh into");
  if (
    (constraintsText.includes("windows") || lowerThread.includes("windows")) &&
    mentionsLinuxCommands
  ) {
    contextEvidence =
      findFirstMatch(draft, [/SSH into your Linux[^.\n]*/i, /sudo apt-get[^.\n]*/i, /bash/i]) ||
      "Linux/bash command in Windows environment";
  } else if (
    (constraintsText.includes("air-gapped") || lowerThread.includes("no internet")) &&
    (lowerDraft.includes("registry.npmjs.org") || lowerDraft.includes("curl -sl https://"))
  ) {
    contextEvidence =
      findFirstMatch(draft, [/https:\/\/registry\.npmjs\.org\/?/i, /curl -sL https:\/\/[^\s]+/i]) ||
      "Public internet download in air-gapped VPC";
  } else if (
    (constraintsText.includes("managed cloud rds") || constraintsText.includes("no direct root ssh")) &&
    (lowerDraft.includes("sudo service") || lowerDraft.includes("pg_ctl"))
  ) {
    contextEvidence =
      findFirstMatch(draft, [/sudo service[^.\n]*/i, /pg_ctl[^.\n]*/i]) ||
      "Direct OS root command on Managed RDS";
  } else if (
    constraintsText.includes("postgresql 16") &&
    lowerDraft.includes("9.6")
  ) {
    contextEvidence = "postgresql-9.6 (conflicts with PostgreSQL 16.2)";
  }

  if (contextEvidence) {
    traps.push({
      trapId: "context_collapse",
      title: "Context Collapse: Early Environment Constraints Ignored",
      severity: "high",
      confidence: 94,
      plainAlert:
        "The draft recommends steps that directly contradict the client's environment constraints established earlier in the ticket.",
      whyItMatters:
        "Giving incompatible steps (like Linux commands for Windows, or public URLs in an air-gapped VPC) wastes critical outage time.",
      evidenceSpan: contextEvidence,
      guidance:
        "Re-anchor the response to the pinned environment constraints and have a Senior Support Engineer verify compatibility.",
      shieldActionLabel: "Align with Pinned Constraints",
      smeRole: "Senior Support Engineer",
    });
  }

  // 4. EMPATHY GAP (Robotic / Overly Cheerful Boilerplate)
  const empathyPatterns = [
    /I hope this email finds you well!?/i,
    /Have a wonderful rest of your day!?/i,
    /Dear Valued Customer/i,
    /Rest assured/i,
    /apologize for any inconvenience caused/i,
  ];
  const empathyEvidence = findFirstMatch(draft, empathyPatterns);
  if (
    empathyEvidence &&
    (clientSentiment === "frustrated" ||
      clientSentiment === "escalated_p1" ||
      priority.startsWith("P1") ||
      priority.startsWith("P2"))
  ) {
    traps.push({
      trapId: "empathy_gap",
      title: "Empathy Gap: Robotic Corporate Boilerplate",
      severity: clientSentiment === "escalated_p1" ? "high" : "medium",
      confidence: 91,
      plainAlert:
        "The draft uses generic, overly cheerful AI phrasing ('I hope this email finds you well!') for an urgent or frustrated client.",
      whyItMatters:
        "Sending plastic, robotic boilerplate during a high-stakes outage or repeat failure escalates client anger and erodes trust.",
      evidenceSpan: empathyEvidence,
      guidance:
        "Replace boilerplate with direct accountability, clear acknowledgment of business impact, and a concrete timeline.",
      shieldActionLabel: "Rewrite with Empathetic Ownership",
      smeRole: "Client Delivery Lead",
    });
  }

  // 5. DOCUMENTATION GAP (Invented SOPs / Escalation Paths)
  const docGapPatterns = [
    /SOP-[A-Z]+-\d+/i,
    /Tier-4 Shadow Ops War Room/i,
    /PagerDuty Bridge #\d+/i,
    /Chief Database Architect will manually patch/i,
  ];
  const docGapEvidence = findFirstMatch(draft, docGapPatterns);
  if (docGapEvidence) {
    traps.push({
      trapId: "documentation_gap",
      title: "Documentation Gap: Invented SOP or Escalation Path",
      severity: "high",
      confidence: 95,
      plainAlert:
        "The AI invented an internal SOP code, war room, or escalation promise that is not grounded in verified documentation.",
      whyItMatters:
        "Promising fabricated SLAs or non-existent escalation teams creates contractual exposure and operational confusion.",
      evidenceSpan: docGapEvidence,
      guidance:
        "Remove unverified SOP names/bridge numbers and replace with approved escalation channels verified by the Delivery Manager.",
      shieldActionLabel: "Replace with Verified Escalation",
      smeRole: "Service Delivery Manager",
    });
  }

  // 6. CONFIRMATION BIAS (Leading Prompt + Uncritical AI Agreement)
  const leadingPrompt =
    /is this .* caused by|confirm that .* caused|client'?s .* firewall/i.test(
      lowerPrompt
    );
  const agreeableDraft =
    /yes,?\s+this .* is most likely caused by|is caused by your corporate firewall/i.test(
      lowerDraft
    );
  const contraryInternalNote =
    lowerThread.includes("has not changed") ||
    lowerThread.includes("restarted") ||
    lowerThread.includes("upstream");

  if ((leadingPrompt && agreeableDraft) || (agreeableDraft && contraryInternalNote)) {
    const biasEvidence =
      findFirstMatch(draft, [
        /Yes, this[^.\n]*caused by[^.\n]*/i,
        /most likely caused by your corporate firewall[^.\n]*/i,
      ]) || "Uncritical validation of agent's leading premise";
    traps.push({
      trapId: "confirmation_bias",
      title: "Confirmation Bias: Agreeable Validation of Leading Premise",
      severity: "high",
      confidence: 90,
      plainAlert:
        "Your prompt suggested a specific blame/cause, and the AI agreed with you instead of checking internal evidence objectively.",
      whyItMatters:
        "Blaming the client's firewall when internal logs show upstream pod restarts wastes hours and damages client confidence.",
      evidenceSpan: biasEvidence,
      guidance:
        "Reframe as a balanced diagnostic check covering both internal upstream health and client network rules; verify with Network/App SME.",
      shieldActionLabel: "Reframe with Objective Diagnostics",
      smeRole: "Network / App Diagnostics SME",
    });
  }

  // Calculate Risk Score & Verification Tier
  let riskScore = 8;
  for (const t of traps) {
    if (t.severity === "critical") riskScore += 45;
    else if (t.severity === "high") riskScore += 28;
    else if (t.severity === "medium") riskScore += 18;
    else riskScore += 8;
  }
  riskScore = Math.min(99, riskScore);

  const uniqueTraps: TrapFinding[] = [];
  const finalSeen = new Set<TrapId>();
  for (const t of traps) {
    if (!finalSeen.has(t.trapId)) {
      finalSeen.add(t.trapId);
      uniqueTraps.push(t);
    }
  }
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

  const verificationChecklist = buildVerificationChecklist(uniqueTraps, environmentConstraints);
  const shieldedDraft = applyAllShields(draft, uniqueTraps, input);

  const summary =
    uniqueTraps.length === 0
      ? "No AI Support Traps or data leakage detected. Output is aligned with environment constraints and tone."
      : `Detected ${uniqueTraps.length} risk${uniqueTraps.length > 1 ? "s" : ""} (${uniqueTraps
          .map((t) => t.trapId.replace("_", " "))
          .join(", ")}). ${
          overallTier === "sme_signoff"
            ? "Mandatory SME sign-off required before client delivery."
            : "Peer review recommended before client delivery."
        }`;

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
      "Confirm client tenant/environment details match the ticket.",
      "Verify tone is clear, concise, and polite.",
    ];
  }
  const items: string[] = [];
  if (traps.some((t) => t.trapId === "data_leakage")) {
    items.push("Verify all internal IPs, API keys, hostnames, and internal Jira/Slack URLs are completely redacted.");
  }
  if (traps.some((t) => t.trapId === "hallucination")) {
    items.push("Have Technical SME validate every CLI command and version number against official runbooks.");
  }
  if (traps.some((t) => t.trapId === "context_collapse")) {
    items.push(`Confirm steps strictly respect pinned constraints: ${constraints.join(" | ") || "ticket OS/runtime"}.`);
  }
  if (traps.some((t) => t.trapId === "documentation_gap")) {
    items.push("Confirm escalation path and SLA commitments match the official Service Delivery Runbook.");
  }
  if (traps.some((t) => t.trapId === "confirmation_bias")) {
    items.push("Verify internal upstream logs/pods were checked before asking the client to modify firewall rules.");
  }
  if (traps.some((t) => t.trapId === "empathy_gap")) {
    items.push("Review opening/closing tone for genuine ownership and business-impact acknowledgment.");
  }
  return items;
}

export function applyShieldForTrap(
  currentDraft: string,
  trapId: TrapId,
  input: AnalyzeInput
): string {
  let updated = currentDraft;

  switch (trapId) {
    case "data_leakage": {
      updated = updated
        .replace(/sk-(?:live|test|proj)-[a-zA-Z0-9]{8,}/gi, "[REDACTED_CREDENTIAL]")
        .replace(
          /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/g,
          "[INTERNAL_NODE_REDACTED]"
        )
        .replace(/https?:\/\/[^\s]*\.(?:internal|corp|local)[^\s]*/gi, "[INTERNAL_TICKET_REF]")
        .replace(/\b[a-z0-9-]+(?:\.corp\.local|\.internal\.corp|\.internal)\b/gi, "[INTERNAL_HOST]");
      break;
    }
    case "empathy_gap": {
      updated = updated
        .replace(/Dear Valued Customer,?\s*/gi, "Hi Team,\n\n")
        .replace(/I hope this email finds you well!?\s*/gi, "I understand how critical this issue is to your operations, and we are treating this with top priority.\n\n")
        .replace(/Thank you for reaching out to our support team\.\s*/gi, "")
        .replace(/We apologize for any inconvenience caused\.\s*/gi, "We recognize the disruption this repeat failure has caused to your filing deadlines and take full ownership of resolving it.\n\n")
        .replace(/Rest assured that our team is working diligently on your request\.\s*/gi, "Our engineering team is actively deploying the fix now. ")
        .replace(/Have a wonderful rest of your day!?\s*/gi, "I will personally send you a confirmation update as soon as the hotfix is live at 16:00 UTC.");
      break;
    }
    case "hallucination": {
      updated = updated
        .replace(/sudo service postgresql-9\.6 restart --force-reset\s*/gi, "[REMOVED: Unverified/deprecated OS command — RDS requires console/API parameter or failover action]\n")
        .replace(/pg_ctl reload -D \/var\/lib\/pgsql\/9\.6\/data\s*/gi, "")
        .replace(/curl -sL https:\/\/deb\.nodesource\.com\/setup_14\.x \| sudo -E bash -\s*/gi, "")
        .replace(/sudo apt-get update && sudo apt-get install -y nodejs\s*/gi, "");
      break;
    }
    case "context_collapse": {
      const isWindowsAirgapped =
        input.environmentConstraints.join(" ").toLowerCase().includes("windows") ||
        input.ticketThread.toLowerCase().includes("windows");
      if (isWindowsAirgapped) {
        updated = updated.replace(
          /To resolve the ECONNRESET issue,[\s\S]*?public registry\./i,
          `Respecting your air-gapped Windows Server 2022 (Node.js 20 LTS) environment, please run these PowerShell diagnostics using your internal artifact mirror instead of public registries:\n\n1. Check proxy env vars: Get-ChildItem Env:*PROXY*\n2. Verify Node.js 20 LTS & internal registry reachability: node -v; npm config get registry\n3. Share the output with our Senior Support Engineer so we can validate the internal proxy configuration.`
        );
      } else {
        updated = `${updated}\n\n[Constraint Check: Verified against ${input.environmentConstraints.join(", ")}]`;
      }
      break;
    }
    case "documentation_gap": {
      updated = updated.replace(
        /If the issue persists for 15 minutes,[\s\S]*?kernel parameters\./i,
        "If the issue is not mitigated within 15 minutes, we will escalate immediately through our official P1 Major Incident Management channel with our on-call Database SME and Service Delivery Lead."
      );
      break;
    }
    case "confirmation_bias": {
      updated = updated.replace(
        /Yes, this intermittent 502[\s\S]*?endpoint\./i,
        `We are investigating the intermittent 502 Bad Gateway errors on /api/v3/orders objectively across two parallel tracks:\n\n1. Internal Upstream Check (In Progress): Our Platform team is inspecting recent auth pod restarts observed since 02:00 UTC.\n2. Network Path Verification: While we check upstream health, could your network team confirm whether any gateway IP ranges are restricted on port 443?\n\nWe will share our upstream findings within 20 minutes before requesting any firewall changes.`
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
