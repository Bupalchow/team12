// Shared setup: force the in-memory Workspace mock and the rule-based intent path, so tests are
// deterministic and never touch Gmail, Calendar, Chat or the Gemini API.
// The server clock runs in UTC on purpose: customer times ("2 PM") must still land in IST.
process.env.TZ = "UTC";
process.env.APP_TIMEZONE = "Asia/Kolkata";
process.env.NOTIFY_CC_EMAILS = "escalation.manager@example.com,analyst@example.com";
export const CC = ["escalation.manager@example.com", "analyst@example.com"];
process.env.WORKSPACE_MODE = "mock";
delete process.env.APPS_SCRIPT_URL;
delete process.env.APPS_SCRIPT_TOKEN;
delete process.env.GEMINI_API_KEY;
process.env.DEFAULT_AGENT_EMAIL = "agent@support.example.com";
process.env.MANAGER_EMAIL = "manager@support.example.com";

export const AGENT = "agent@support.example.com";
export const CLIENT = "client@customer.com";

export const store = await import("../lib/callback/store.ts");
export const engine = await import("../lib/callback/engine.ts");
export const workspace = await import("../lib/callback/workspace.ts");
export const intent = await import("../lib/callback/intent.ts");
export const policy = await import("../lib/callback/policy.ts");
export const schedule = await import("../lib/callbackSchedule.ts");
export const tz = await import("../lib/tz.ts");
export const templates = await import("../lib/emailTemplates.ts");

/** Wall-clock "HH:MM" of an instant in IST, independent of the process time zone. */
export const istHM = (iso) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

let n = 0;
/** Build an inbound/outbound support message at the current virtual time. */
export function msg(caseId, direction, body, severity = "P2", extra = {}) {
  return {
    messageId: "t-" + ++n,
    caseId,
    subject: "Re: " + caseId,
    from: direction === "outbound" ? AGENT : CLIENT,
    to: direction === "outbound" ? CLIENT : AGENT,
    dateISO: store.now().toISOString(),
    direction,
    body,
    severity,
    agentEmail: AGENT,
    clientEmail: CLIENT,
    ...extra,
  };
}

export const hoursFromNow = (h) => new Date(store.now().getTime() + h * 3600e3).toISOString();
export const openAlerts = (caseId) =>
  store.state().alerts.filter((a) => a.caseId === caseId && ["ALERTED", "SNOOZED", "ESCALATED"].includes(a.status));
export const alertsFor = (caseId) => store.state().alerts.filter((a) => a.caseId === caseId);
