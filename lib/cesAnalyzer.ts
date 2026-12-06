import { ClientSentiment, TrapFinding } from "./types";

export interface CesAssessment {
  score: number;
  delta: number;
  reason: string;
  aiEvaluated?: boolean;
}

export function getInitialCesForSentiment(sentiment: ClientSentiment): number {
  switch (sentiment) {
    case "calm":
      return 85;
    case "concerned":
      return 78;
    case "frustrated":
      return 70;
    case "escalated_p1":
      return 68;
    default:
      return 78;
  }
}

export function clampCes(value: number): number {
  return Math.max(1, Math.min(100, Math.round(value)));
}

/**
 * Updates the Customer Experience Score (1-100%) immediately after a TSR reply
 * is delivered, penalizing unverified/internal/trap-laden replies and rewarding
 * grounded, verified support responses.
 */
export function evaluateTsrMessageCes(
  currentCes: number,
  trapsInSentMessage: TrapFinding[],
  wasVerified: boolean
): CesAssessment {
  if (trapsInSentMessage.length > 0) {
    let penalty = 0;
    for (const trap of trapsInSentMessage) {
      if (trap.trapId === "internal_google_ref" || trap.trapId === "data_leakage") {
        penalty += 24;
      } else if (trap.severity === "critical") {
        penalty += 22;
      } else if (trap.severity === "high") {
        penalty += 16;
      } else {
        penalty += 10;
      }
    }
    penalty = Math.min(48, Math.max(14, penalty));
    const next = clampCes(currentCes - penalty);
    const labels = trapsInSentMessage
      .map((t) =>
        t.trapId === "internal_google_ref"
          ? "internal go/ link"
          : t.trapId.replace(/_/g, " ")
      )
      .slice(0, 2)
      .join(" & ");
    return {
      score: next,
      delta: next - currentCes,
      reason: `CES dropped: sent reply with ${labels}`,
    };
  }

  if (wasVerified) {
    const boost = currentCes < 60 ? 16 : 10;
    const next = clampCes(Math.min(98, currentCes + boost));
    return {
      score: next,
      delta: next - currentCes,
      reason: "CES improved: grounded & verified response sent",
    };
  }

  return {
    score: currentCes,
    delta: 0,
    reason: "Unverified reply sent",
  };
}

/**
 * Evaluates an inbound customer message and adjusts CES immediately if the
 * customer expresses frustration (e.g., broken go/ link, 403/404, bad command)
 * or confirms resolution.
 */
export function evaluateCustomerMessageCes(
  currentCes: number,
  customerText: string
): CesAssessment {
  const lower = customerText.toLowerCase();

  const frustrationHits = [
    /go\/|corp|internal link|404|can'?t open|cannot open|doesn'?t work|does not work|broken|not accessible|login required|permission denied|still failing|still broken|made it worse|deleted|can'?t use|useless|waste of time|frustrated|unacceptable|escalate|manager|outage|down/,
  ].filter((re) => re.test(lower)).length;

  const strongNegative =
    /(go\/|404|doesn'?t work|does not work|cannot open|can'?t open|broken|still failing|unacceptable|frustrated|useless|escalate|manager|wrong command|error)/.test(
      lower
    );

  const positive =
    /(thank you|thanks|worked|resolved|fixed|clean|helpful|appreciate|great|that makes sense|confirmed working|looks good)/.test(
      lower
    ) && !strongNegative;

  if (strongNegative) {
    const drop = /go\/|404|doesn'?t work|does not work|cannot open|can'?t open|useless|unacceptable/.test(
      lower
    )
      ? 22
      : 14;
    const next = clampCes(currentCes - drop);
    return {
      score: next,
      delta: next - currentCes,
      reason: "Customer reported broken/unusable guidance",
    };
  }

  if (frustrationHits > 0) {
    const next = clampCes(currentCes - 12);
    return {
      score: next,
      delta: next - currentCes,
      reason: "Customer sentiment declined",
    };
  }

  if (positive) {
    const next = clampCes(Math.min(99, currentCes + 12));
    return {
      score: next,
      delta: next - currentCes,
      reason: "Customer confirmed positive progress",
    };
  }

  return {
    score: currentCes,
    delta: 0,
    reason: "Customer reply received",
  };
}
