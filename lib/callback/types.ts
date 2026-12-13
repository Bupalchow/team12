export type Sev = "P1" | "P2" | "P3";
export type Direction = "CLIENT_REQUEST" | "AGENT_PROMISE";
export type IntentStatus = "NEW" | "CANCEL" | "DEFER" | "FOLLOWUP" | "NONE";

export type AlertStatus =
  | "ALERTED"
  | "SCHEDULED"
  | "RESOLVED"
  | "ESCALATED"
  | "SNOOZED"
  | "CANCELLED";

export const OPEN_STATUSES: AlertStatus[] = ["ALERTED", "SNOOZED", "ESCALATED"];

export interface InboundMessage {
  messageId: string;
  caseId: string;
  subject?: string;
  from: string;
  to: string;
  dateISO: string;
  direction: "inbound" | "outbound"; // inbound = from client, outbound = from agent
  body: string;
  severity?: Sev;
  agentEmail?: string;
  clientEmail?: string;
}

export interface IntentResult {
  isCallback: boolean;
  status: IntentStatus;
  direction: Direction;
  quote: string;
  deadlineText: string | null;
  deadlineISO: string | null;
  angry: boolean;
  confidence: number;
  reasoning: string;
  source: "gemini" | "heuristic";
}

export interface AuditEntry {
  ts: string;
  event: string;
  actor: string;
  detail: string;
}

export interface Slot {
  startISO: string;
  endISO: string;
}

export interface Alert {
  id: string;
  caseId: string;
  severity: Sev;
  direction: Direction;
  status: AlertStatus;
  quote: string;
  subject: string;
  deadlineISO: string;
  deadlineReason: string;
  escalateAtISO: string;
  confidence: number;
  intentSource: "gemini" | "heuristic";
  agentEmail: string;
  clientEmail: string;
  sourceMessageId: string;
  slots: Slot[];
  createdAt: string;
  updatedAt: string;
  resolvedBy?: string;
  meetLink?: string;
  eventId?: string;
  escalatedReason?: string;
  audit: AuditEntry[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  startISO: string;
  endISO: string;
  attendees: string[];
  meetLink: string;
  matchReason?: string;
  deduped?: boolean;
  createdAtISO: string;
}

export interface OutboxItem {
  id: string;
  ts: string;
  channel: "chat-agent" | "chat-manager" | "gmail" | "calendar";
  title: string;
  body: string;
  alertId?: string;
}
