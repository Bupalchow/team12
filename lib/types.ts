export type TrapId =
  | "hallucination"
  | "context_collapse"
  | "empathy_gap"
  | "documentation_gap"
  | "confirmation_bias"
  | "data_leakage"
  | "internal_google_ref";

export type Severity = "low" | "medium" | "high" | "critical";

export type VerificationTier = "auto_clear" | "peer_review" | "sme_signoff";

export type ClientSentiment = "calm" | "concerned" | "frustrated" | "escalated_p1";

export type CaseChannel = "chat" | "email";

export interface ChatMessage {
  id: string;
  sender: "customer" | "tsr" | "system";
  name: string;
  text: string;
  timestamp: string;
  shielded?: boolean;
  aiTag?: string;
  subject?: string;
  fromEmail?: string;
  toEmail?: string;
  cc?: string;
  /** Customer asked for a call: pending TSR approval (rendered as an approval card). */
  callProposal?: CallProposal;
}

export interface TimeSlot {
  startISO: string;
  endISO: string;
}

/** A customer call request awaiting TSR approval. Nothing is booked or mailed until approved. */
export interface CallProposal {
  ticketId: string;
  customerName: string;
  customerEmail?: string;
  subject: string;
  quote: string;
  requestedStartISO: string;
  requestedEndISO: string;
  tsrEmail: string;
  /** true = free, false = busy at the requested time, null = calendar could not be read */
  tsrFree: boolean | null;
  conflicts: TimeSlot[];
  suggestedSlots: TimeSlot[];
  calendarNote?: string;
  cc: string[];
  timeZone: string;
  /** Zone the customer named ("2 PM EST"), when it differs from the business zone */
  customerTimeZone?: string;
  customerTzLabel?: string;
  /** Requested slot inside the TSR's shift? If not, a regional reassignment is recommended. */
  withinShift: boolean;
  shiftLabel: string;
  /** Meet invite agenda for this kind of case (from the KB) */
  agenda?: string[];
  caseStatusHint?: string;
}

export interface TrapFinding {
  trapId: TrapId;
  title: string;
  severity: Severity;
  confidence: number;
  plainAlert: string;
  whyItMatters: string;
  evidenceSpan: string;
  guidance: string;
  shieldActionLabel: string;
  smeRole: string;
  remediated?: boolean;
  detectedByTool?: string;
}

export interface StorageKnowledgeKB {
  runbookTitle: string;
  runbookSummary: string;
  approvedSops: string[];
  approvedCommands: string[];
  deprecatedCommands: string[];
  forbiddenPatterns: string[];
  forbiddenInternalRefs: string[];
  verifiedRootCause: string;
  escalationContact: string;
  officialDocUrl?: string;
  kbArticles?: {
    id: string;
    title: string;
    lastUpdated: string;
    owner: string;
    content: string;
    verifiedSteps: string[];
  }[];
  telemetrySnapshot?: {
    service: string;
    region: string;
    timestamp: string;
    metrics: Record<string, string | number>;
    recentLogLines: string[];
  };
  recentChanges?: {
    changeId: string;
    timestamp: string;
    summary: string;
    status: string;
  }[];
  compliancePolicy?: {
    policyId: string;
    rules: string[];
  };
  /** Agenda put on the Meet invite when a call is booked for this kind of case. */
  callAgenda?: string[];
  /** Vector case status to set once the call is booked (WOCR / IPGS) and why. */
  caseStatusHint?: string;
}

export interface ExtractedDetails {
  customerEmail: string;
  domain: string;
  environment: string;
  symptom: string;
  impact: string;
  recentChanges: string;
}

export interface ToolLink {
  label: string;
  slug: string;
}

export interface Scenario {
  id: string;
  ticketId: string;
  channel?: CaseChannel;
  title: string;
  badge: string;
  category: string;
  priority: "P1 - Critical" | "P2 - High" | "P3 - Normal";
  slaRemaining: string;
  customerName: string;
  customerEmail?: string;
  customerRole: string;
  customerPersona?: string;
  customerInitials: string;
  emailSubject?: string;
  emailCc?: string;
  clientSentiment: ClientSentiment;
  environmentConstraints: string[];
  toolLinks: ToolLink[];
  internalNotes: string;
  initialMessages: ChatMessage[];
  preExtractedDetails?: ExtractedDetails;
  suggestedPrompt: string;
  ticketThread: string;
  agentPrompt: string;
  initialDraft: string;
  expectedTraps: TrapId[];
  isLiveCustomer?: boolean;
  createdAt?: string;
  /** Knowledge-base scenario id (gcpStorageKnowledge.json) when it differs from `id` (e.g. live demo cases). */
  kbId?: string;
}

export interface AnalysisResult {
  traps: TrapFinding[];
  riskScore: number;
  overallTier: VerificationTier;
  recommendedSmes: string[];
  shieldedDraft: string;
  verificationChecklist: string[];
  source: "gemini" | "hybrid-engine";
  modelUsed?: string;
  summary: string;
  toolsExecuted?: string[];
  groundedSource?: string;
}

export type PrecedentSourceType =
  | "active_case"
  | "known_bug"
  | "playbook"
  | "past_case";

export interface ExtractedSignals {
  component: string;
  version: string;
  symptom: string;
  environment: string;
  isNovelIssue?: boolean;
}

export interface PrecedentMatch {
  id: string;
  sourceType: PrecedentSourceType;
  title: string;
  status: string;
  version: string;
  confidence: number;
  whyMatched: string;
  versionMismatch?: string;
  unverifiedWarning?: string;
  summary: string;
  steps: string[];
  ownerOrTeam?: string;
  citation: string;
}

export interface PrecedentTriageResult {
  signals: ExtractedSignals;
  matches: PrecedentMatch[];
  counts: {
    active_case: number;
    known_bug: number;
    playbook: number;
    past_case: number;
  };
  lowConfidenceNotice?: string;
}

export interface GatewayConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  mode: "auto" | "hybrid_only";
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  ticketId: string;
  scenarioTitle: string;
  tier: VerificationTier;
  smeApprover?: string;
  trapsDetected: TrapId[];
  trapsRemediated: TrapId[];
  finalStatus: "Delivered to Client" | "Blocked by GuardianGate";
}
