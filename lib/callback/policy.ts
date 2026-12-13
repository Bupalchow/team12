import { Sev } from "./types";

// Mirrors the SLA_Policy tab in Google Sheets (Apps Script getSlaPolicy overrides these when connected).
export interface SlaRow {
  severity: Sev;
  inferHours: number; // default time-to-schedule when the commitment has no explicit time
  escalateBufferMin: number; // escalate this long BEFORE the deadline if still unscheduled
}

export const DEFAULT_SLA: SlaRow[] = [
  { severity: "P1", inferHours: 1, escalateBufferMin: 15 },
  { severity: "P2", inferHours: 4, escalateBufferMin: 30 },
  { severity: "P3", inferHours: 24, escalateBufferMin: 120 },
];

export function slaFor(sev: Sev, table: SlaRow[] = DEFAULT_SLA): SlaRow {
  return table.find((r) => r.severity === sev) ?? DEFAULT_SLA[1];
}

export interface DeadlineDecision {
  deadlineISO: string;
  escalateAtISO: string;
  reason: string;
}

/** Explicit time wins; otherwise infer from severity SLA with a transparent reason. */
export function decideDeadline(
  sev: Sev,
  messageTs: Date,
  explicitISO: string | null,
  deadlineText: string | null,
  table: SlaRow[] = DEFAULT_SLA
): DeadlineDecision {
  const sla = slaFor(sev, table);
  let deadline: Date;
  let reason: string;
  const explicit = explicitISO ? new Date(explicitISO) : null;
  if (explicit && !isNaN(explicit.getTime()) && explicit.getTime() > messageTs.getTime()) {
    deadline = explicit;
    reason = `Explicit commitment "${deadlineText ?? explicitISO}" taken as stated.`;
  } else {
    deadline = new Date(messageTs.getTime() + sla.inferHours * 3600_000);
    reason = `${
      deadlineText ? `"${deadlineText}" is ambiguous. ` : "No time given. "
    }Inferred from ${sev} SLA policy: ${sla.inferHours}h after the message.`;
  }
  const escalateAt = new Date(deadline.getTime() - sla.escalateBufferMin * 60_000);
  // never escalate before the alert had a chance to be acted on
  const floor = new Date(messageTs.getTime() + 5 * 60_000);
  return {
    deadlineISO: deadline.toISOString(),
    escalateAtISO: (escalateAt < floor ? floor : escalateAt).toISOString(),
    reason: `${reason} Escalates ${sla.escalateBufferMin}m before deadline if unscheduled.`,
  };
}
