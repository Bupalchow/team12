export type TrapId =
  | "hallucination"
  | "context_collapse"
  | "empathy_gap"
  | "documentation_gap"
  | "confirmation_bias"
  | "data_leakage";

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

export interface SyntheticScenarioKB {
  runbookTitle: string;
  runbookSummary: string;
  approvedSops: string[];
  approvedCommands: string[];
  deprecatedCommands: string[];
  forbiddenPatterns: string[];
  forbiddenInternalRefs: string[];
  verifiedRootCause: string;
  escalationContact: string;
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
}

export interface AnalysisResult {
  traps: TrapFinding[];
  riskScore: number;
  overallTier: VerificationTier;
  recommendedSmes: string[];
  shieldedDraft: string;
  verificationChecklist: string[];
  source: "litellm" | "hybrid-engine";
  modelUsed?: string;
  summary: string;
  toolsExecuted?: string[];
  groundedSource?: string;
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
