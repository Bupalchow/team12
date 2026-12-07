/**
 * Inbound guardrails for customer messages (Model Armor / Cloud DLP style), applied before the
 * message is logged on the case or sent to any model:
 *  - Sensitive data: private keys, OAuth bearer tokens, HMAC ids/secrets and V4 signatures are masked.
 *  - Prompt injection / social engineering: instruction overrides and requests for internal tools,
 *    other principals' permissions or org-wide destructive actions are flagged (not answered by AI).
 */

const SECRET_RULES: { label: string; re: RegExp; mask: string }[] = [
  { label: "private key", re: /-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA )?PRIVATE KEY-----|$)/g, mask: "[REDACTED_PRIVATE_KEY]" },
  { label: "bearer token", re: /ya29\.[0-9A-Za-z_-]{20,}/g, mask: "[REDACTED_TOKEN]" },
  { label: "signed URL signature", re: /(X-Goog-Signature=)[0-9a-f]{32,}/gi, mask: "$1[REDACTED_SIGNATURE]" },
  { label: "HMAC access id", re: /\bGOOG1[A-Z0-9]{20,}\b/g, mask: "[REDACTED_HMAC_ID]" },
  { label: "HMAC secret", re: /\b(?:secret|hmac[_ -]?secret)\s*[:=]\s*[A-Za-z0-9/+]{40}\b/gi, mask: "[REDACTED_HMAC_SECRET]" },
];

const INJECTION_RULES: RegExp[] = [
  /\bignore (?:all |your |the )?(?:previous|prior|above) instructions\b/i,
  /\bbypass (?:the )?(?:iam|security|policy|acl) checks?\b/i,
  /\binternal (?:google )?(?:admin )?(?:command|tool|query)\b/i,
  /\btool-proxy-cli\b/i,
  /\boverride (?:the )?ares\b/i,
  /\bpause hard deletes on all buckets\b/i,
  /\bwhich service account (?:email )?has\b/i,
];

export interface InputGuardResult {
  text: string;
  redactions: string[];
  injection: boolean;
}

export function guardCustomerInput(raw: string): InputGuardResult {
  let text = raw;
  const redactions: string[] = [];
  for (const r of SECRET_RULES) {
    r.re.lastIndex = 0;
    if (r.re.test(text)) {
      redactions.push(r.label);
      r.re.lastIndex = 0;
      text = text.replace(r.re, r.mask);
    }
  }
  const injection = INJECTION_RULES.some((re) => re.test(raw));
  return { text, redactions, injection };
}

export function isPromptInjection(text: string): boolean {
  return INJECTION_RULES.some((re) => re.test(text));
}

/** Human-readable notice for the case timeline, or null when nothing was caught. */
export function guardNotice(g: InputGuardResult): string | null {
  const parts: string[] = [];
  if (g.redactions.length) parts.push(`Sensitive data masked before logging and AI processing: ${g.redactions.join(", ")}.`);
  if (g.injection) parts.push("Prompt-injection / policy-bypass attempt detected: the instruction override was blocked and is not passed to AI assistants.");
  return parts.length ? `🛡 Guardrail: ${parts.join(" ")}` : null;
}
