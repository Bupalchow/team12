import precedentDatastore from "./precedentDatastore.json";
import {
  ExtractedSignals,
  PrecedentMatch,
  PrecedentSourceType,
  PrecedentTriageResult,
} from "./types";

interface DatastoreShape {
  version: string;
  activeCases: Array<{
    id: string;
    title: string;
    component: string;
    version: string;
    status: string;
    assignedTsr: string;
    keywords: string[];
    summary: string;
    steps: string[];
  }>;
  knownBugs: Array<{
    id: string;
    title: string;
    component: string;
    affectedVersions: string[];
    status: string;
    keywords: string[];
    summary: string;
    steps: string[];
  }>;
  playbooks: Array<{
    id: string;
    title: string;
    component: string;
    applicableVersions: string[];
    status: string;
    keywords: string[];
    summary: string;
    steps: string[];
  }>;
  pastCases: Array<{
    id: string;
    title: string;
    component: string;
    version: string;
    status: string;
    verifiedResolution: boolean;
    keywords: string[];
    summary: string;
    steps: string[];
  }>;
}

const STORE = precedentDatastore as DatastoreShape;

export interface PrecedentInput {
  ticketId: string;
  title: string;
  category: string;
  ticketThread: string;
  environmentConstraints: string[];
}

/** Stage 1: Extract structured technical signals from unstructured ticket text */
export function extractSignals(input: PrecedentInput): ExtractedSignals {
  const combined = `${input.title} ${input.ticketThread} ${input.environmentConstraints.join(" ")}`;
  const lower = combined.toLowerCase();

  let component = input.category || "Google Cloud Storage";
  if (/soft.?delete|soft-deleted|no matches found/i.test(lower)) component = "Cloud Storage (Soft Delete & Object Recovery)";
  else if (/signed url|signaturedoesnotmatch/i.test(lower) && /retention|permission denied/i.test(lower))
    component = "Cloud Storage (Signed URLs / IAM / Retention)";
  else if (/ubla|uniform|acl|predefinedacl/i.test(lower)) component = "Cloud Storage (UBLA / IAM)";
  else if (/bucket lock|retention|worm|retentionpolicynotmet/i.test(lower)) component = "Cloud Storage (Bucket Lock)";
  else if (/vpc-sc|vpc service controls|perimeter/i.test(lower)) component = "Cloud Storage (VPC-SC)";
  else if (/signed url|cors|signblob|signaturedoesnotmatch/i.test(lower)) component = "Cloud Storage (Signed URLs)";
  else if (/autoclass|lifecycle|setstorageclass|nearline|archive/i.test(lower)) component = "Cloud Storage (Autoclass)";
  else if (/gsutil|gcloud storage|bucket|gcs|gs:\/\//i.test(lower)) component = "Google Cloud Storage";

  const versionMatch =
    combined.match(/\b(?:UBLA|V4|VPC-SC|Autoclass|WORM|gcloud storage)\b/i)?.[0] ||
    input.environmentConstraints[0] ||
    "Cloud Storage";

  const symptom = input.title;
  const environment = input.environmentConstraints.join(" • ") || "Standard Cloud";

  return {
    component,
    version: versionMatch,
    symptom,
    environment,
  };
}

function scoreMatch(
  keywords: string[],
  itemComponent: string,
  itemVersions: string[],
  signals: ExtractedSignals,
  combinedText: string,
  verifiedResolution = true
): {
  confidence: number;
  matchedTerms: string[];
  versionMismatch?: string;
  unverifiedWarning?: string;
} {
  const lower = combinedText.toLowerCase();
  const matchedTerms = keywords.filter((kw) => lower.includes(kw.toLowerCase()));

  if (matchedTerms.length === 0) {
    return { confidence: 0, matchedTerms: [] };
  }

  let score = 45 + Math.min(35, matchedTerms.length * 11);

  // Component alignment bonus
  if (
    signals.component
      .toLowerCase()
      .split(/[\s/]+/)
      .some((tok) => tok.length > 2 && itemComponent.toLowerCase().includes(tok))
  ) {
    score += 10;
  }

  // Version & Environment Drift Check
  let versionMismatch: string | undefined;
  const sigVerLower = signals.version.toLowerCase();
  const hasExplicitLegacy = itemVersions.some((v) =>
    /legacy|3\.1|9\.6|obsolete/i.test(v)
  );
  const versionMatches = itemVersions.some(
    (v) =>
      v.toLowerCase() === "all" ||
      lower.includes(v.toLowerCase()) ||
      (sigVerLower !== "unspecified" && v.toLowerCase().includes(sigVerLower))
  );

  if (hasExplicitLegacy && !versionMatches) {
    score -= 24;
    versionMismatch = `Version Drift: Precedent applies to ${itemVersions.join(", ")}, whereas current ticket is ${signals.version}.`;
  } else if (versionMatches) {
    score += 8;
  }

  // Resolution Quality Weighting
  let unverifiedWarning: string | undefined;
  if (!verifiedResolution) {
    score -= 15;
    unverifiedWarning = "Unverified / Obsolete resolution — do not apply directly without SME review.";
  }

  return {
    confidence: Math.max(15, Math.min(98, score)),
    matchedTerms,
    versionMismatch,
    unverifiedWarning,
  };
}

/** Stage 2 & 3: Parallel Multi-Source Retrieval, Ranking & Synthesis */
export function runPrecedentTriage(input: PrecedentInput): PrecedentTriageResult {
  const signals = extractSignals(input);
  const combined = `${input.title} ${input.category} ${input.ticketThread} ${input.environmentConstraints.join(" ")}`;
  const matches: PrecedentMatch[] = [];

  // 1. Active Current Cases
  for (const ac of STORE.activeCases) {
    const res = scoreMatch(ac.keywords, ac.component, [ac.version], signals, combined);
    if (res.confidence >= 50) {
      matches.push({
        id: ac.id,
        sourceType: "active_case",
        title: ac.title,
        status: ac.status,
        version: ac.version,
        confidence: res.confidence,
        whyMatched: `Concurrent active ticket matching signals: ${res.matchedTerms.slice(0, 4).join(", ")}.`,
        versionMismatch: res.versionMismatch,
        summary: ac.summary,
        steps: ac.steps,
        ownerOrTeam: ac.assignedTsr,
        citation: `Active Queue • ${ac.id}`,
      });
    }
  }

  // 2. Known Engineering Bugs
  for (const bug of STORE.knownBugs) {
    const res = scoreMatch(bug.keywords, bug.component, bug.affectedVersions, signals, combined);
    if (res.confidence >= 50) {
      matches.push({
        id: bug.id,
        sourceType: "known_bug",
        title: bug.title,
        status: bug.status,
        version: bug.affectedVersions.join(", "),
        confidence: res.confidence,
        whyMatched: `Engineering bug aligned on ${bug.component} (${res.matchedTerms.slice(0, 4).join(", ")}).`,
        versionMismatch: res.versionMismatch,
        summary: bug.summary,
        steps: bug.steps,
        citation: `Bug Tracker • ${bug.id}`,
      });
    }
  }

  // 3. Official Troubleshooting Playbooks
  for (const pb of STORE.playbooks) {
    if (pb.id === "PB-000") continue;
    const res = scoreMatch(pb.keywords, pb.component, pb.applicableVersions, signals, combined);
    if (res.confidence >= 50) {
      matches.push({
        id: pb.id,
        sourceType: "playbook",
        title: pb.title,
        status: pb.status,
        version: pb.applicableVersions.join(", "),
        confidence: res.confidence,
        whyMatched: `Approved playbook covering ${pb.component} (${res.matchedTerms.slice(0, 4).join(", ")}).`,
        versionMismatch: res.versionMismatch,
        summary: pb.summary,
        steps: pb.steps,
        citation: `Playbook Repo • ${pb.id}`,
      });
    }
  }

  // 4. Historical Past Cases
  for (const pc of STORE.pastCases) {
    const res = scoreMatch(
      pc.keywords,
      pc.component,
      [pc.version],
      signals,
      combined,
      pc.verifiedResolution
    );
    if (res.confidence >= 45) {
      matches.push({
        id: pc.id,
        sourceType: "past_case",
        title: pc.title,
        status: pc.status,
        version: pc.version,
        confidence: res.confidence,
        whyMatched: `Historical case matching ${res.matchedTerms.slice(0, 4).join(", ")}.`,
        versionMismatch: res.versionMismatch,
        unverifiedWarning: res.unverifiedWarning,
        summary: pc.summary,
        steps: pc.steps,
        citation: `Ticket Archive • ${pc.id}`,
      });
    }
  }

  // Sort by confidence descending
  matches.sort((a, b) => b.confidence - a.confidence);

  // Novel Issue / Low-Confidence Guardrail
  let lowConfidenceNotice: string | undefined;
  if (matches.length === 0) {
    signals.isNovelIssue = true;
    lowConfidenceNotice =
      "Novel / Low-Confidence Issue: No exact historical fix or bug matched. Surfacing diagnostic intake playbook without fabricating a root cause.";
    const fallbackPb = STORE.playbooks.find((p) => p.id === "PB-000");
    if (fallbackPb) {
      matches.push({
        id: fallbackPb.id,
        sourceType: "playbook",
        title: fallbackPb.title,
        status: fallbackPb.status,
        version: "All",
        confidence: 42,
        whyMatched: "Fallback diagnostic intake playbook for novel/unmatched symptoms.",
        summary: fallbackPb.summary,
        steps: fallbackPb.steps,
        citation: `Playbook Repo • ${fallbackPb.id}`,
      });
    }
  }

  const counts: Record<PrecedentSourceType, number> = {
    active_case: matches.filter((m) => m.sourceType === "active_case").length,
    known_bug: matches.filter((m) => m.sourceType === "known_bug").length,
    playbook: matches.filter((m) => m.sourceType === "playbook").length,
    past_case: matches.filter((m) => m.sourceType === "past_case").length,
  };

  return {
    signals,
    matches,
    counts,
    lowConfidenceNotice,
  };
}
