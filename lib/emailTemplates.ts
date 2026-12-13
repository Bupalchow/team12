import { APP_TZ, fmtDateTime, fmtRange, tzLabel } from "@/lib/tz";

/**
 * Email templates. Inline styles + table layout only, so they render the same in Gmail,
 * Outlook and mobile clients. Every template also returns a plain-text body.
 */

const esc = (s: string) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const linkify = (escaped: string) =>
  escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0b57d0;text-decoration:none">$1</a>');

const FONT = "font-family:'Google Sans',Roboto,'Segoe UI',Arial,sans-serif";

function shell(opts: { accent: string; eyebrow: string; heading: string; inner: string; footer?: string }): string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f3f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(60,64,67,.2);${FONT}">
<tr><td style="background:${opts.accent};padding:28px 32px">
<div style="color:rgba(255,255,255,.85);font-size:12px;letter-spacing:1.2px;text-transform:uppercase;font-weight:600">${esc(opts.eyebrow)}</div>
<div style="color:#ffffff;font-size:24px;font-weight:600;margin-top:6px;line-height:1.3">${esc(opts.heading)}</div>
</td></tr>
<tr><td style="padding:28px 32px;color:#202124;font-size:14px;line-height:1.6">${opts.inner}</td></tr>
<tr><td style="padding:18px 32px;background:#f8f9fa;border-top:1px solid #e8eaed;color:#5f6368;font-size:12px;line-height:1.5">
${opts.footer ?? "Sent by GuardianGate Call Assistant · Google Cloud Support"}
</td></tr></table></td></tr></table></body></html>`;
}

function row(label: string, valueHtml: string): string {
  return `<tr><td style="padding:8px 0;color:#5f6368;font-size:13px;width:140px;vertical-align:top">${esc(label)}</td>
<td style="padding:8px 0;color:#202124;font-size:14px;vertical-align:top">${valueHtml}</td></tr>`;
}

function button(href: string, label: string, color = "#0b57d0"): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 4px"><tr>
<td style="border-radius:24px;background:${color}"><a href="${esc(href)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:24px">${esc(label)}</a></td>
</tr></table>`;
}

export interface CallEmailData {
  kind: "confirmed" | "rescheduled";
  ticketId: string;
  customerName: string;
  subject: string;
  quote: string;
  startISO: string;
  endISO: string;
  previousStartISO?: string;
  meetLink?: string;
  tsrEmail?: string;
  customerInvited: boolean;
  cc: string[];
  approvedBy?: string;
  agenda?: string[];
  /** Zone the customer asked in ("2 PM EST"): shown first, business time second */
  customerTimeZone?: string;
}

export function renderCallEmail(d: CallEmailData): { subject: string; text: string; html: string } {
  const local = fmtRange(d.startISO, d.endISO);
  const cust = d.customerTimeZone && d.customerTimeZone !== APP_TZ ? fmtRange(d.startISO, d.endISO, d.customerTimeZone) : null;
  const when = cust ? `${cust} (${local})` : local;
  const resched = d.kind === "rescheduled";
  const subjWhen = cust ? fmtDateTime(d.startISO, d.customerTimeZone) : fmtDateTime(d.startISO);
  const subject = resched
    ? `[${d.ticketId}] Support call moved to ${subjWhen}`
    : `[${d.ticketId}] Support call confirmed · ${subjWhen}`;

  const text = [
    resched ? `Your support call has been rescheduled.` : `Your support call is confirmed.`,
    ``,
    `Case: ${d.ticketId} · ${d.subject}`,
    `When: ${when}`,
    resched && d.previousStartISO ? `Previously: ${fmtDateTime(d.previousStartISO)}` : ``,
    `Join: ${d.meetLink || "(Meet link will appear on the calendar invite)"}`,
    ``,
    ...(d.agenda?.length ? [`Agenda:`, ...d.agenda.map((a) => `- ${a}`), ``] : []),
    `Customer request: "${d.quote}"`,
    d.tsrEmail ? `Support engineer: ${d.tsrEmail}` : ``,
    d.customerInvited ? `` : `Note: no valid customer email on file; share the Meet link with ${d.customerName} manually.`,
    d.cc.length ? `CC: ${d.cc.join(", ")}` : ``,
  ].filter((l, i, a) => l !== `` || a[i - 1] !== ``).join("\n");

  const timeCard = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8f0fe;border-radius:12px">
<tr><td style="padding:18px 20px">
<div style="font-size:12px;color:#1a73e8;font-weight:600;text-transform:uppercase;letter-spacing:.8px">${resched ? "New time" : "When"}</div>
<div style="font-size:20px;color:#174ea6;font-weight:600;margin-top:4px">${esc(cust ?? local)}</div>
${cust ? `<div style="font-size:13px;color:#174ea6;margin-top:2px">${esc(local)}</div>` : ""}
${resched && d.previousStartISO ? `<div style="font-size:13px;color:#5f6368;margin-top:6px">Was <span style="text-decoration:line-through">${esc(fmtDateTime(d.previousStartISO))}</span></div>` : ""}
<div style="font-size:12px;color:#5f6368;margin-top:6px">${cust ? "Your requested time zone first, support time zone below" : `All times in ${esc(tzLabel())} (${esc(APP_TZ)})`} · 30 minutes · Google Meet</div>
</td></tr></table>`;

  const inner = `<p style="margin:0 0 18px">Hi ${esc(d.customerName)},<br>${resched
      ? "As requested, we have moved your call with Google Cloud Support. The Meet link stays the same."
      : "Thanks for reaching out. A support engineer has confirmed a live call for your case."}</p>
${timeCard}
${d.meetLink ? button(d.meetLink, "Join Google Meet") + `<div style="font-size:12px;color:#5f6368">or open <a href="${esc(d.meetLink)}" style="color:#0b57d0">${esc(d.meetLink)}</a></div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;border-top:1px solid #e8eaed">
${row("Case", `<b>${esc(d.ticketId)}</b> · ${esc(d.subject)}`)}
${d.agenda?.length ? row("Agenda", `<ol style="margin:0;padding-left:18px">${d.agenda.map((a) => `<li style="margin:2px 0">${esc(a)}</li>`).join("")}</ol>`) : ""}
${row("Your request", `<span style="display:block;border-left:3px solid #dadce0;padding-left:10px;color:#3c4043;font-style:italic">&ldquo;${esc(d.quote)}&rdquo;</span>`)}
${d.tsrEmail ? row("Support engineer", esc(d.tsrEmail)) : ""}
${d.cc.length ? row("Also invited", esc(d.cc.join(", "))) : ""}
</table>
${d.customerInvited ? "" : `<div style="margin-top:18px;padding:12px 14px;background:#fef7e0;border-radius:8px;color:#7a5d00;font-size:13px">No valid customer email on file. Share the Meet link with ${esc(d.customerName)} manually.</div>`}`;

  const html = shell({
    accent: resched ? "#e37400" : "#0b57d0",
    eyebrow: `${d.ticketId} · Google Cloud Support`,
    heading: resched ? "Your support call has been rescheduled" : "Your support call is confirmed",
    inner,
    footer: `A calendar invite has been sent to all participants.${d.approvedBy ? ` Approved by ${esc(d.approvedBy)}.` : ""}<br>Sent by GuardianGate Call Assistant · Google Cloud Support`,
  });
  return { subject, text, html };
}

/** Wraps any plain-text notification (alerts, escalations, nudges) in the same branded layout. */
export function renderNoticeEmail(subject: string, body: string): string {
  const urgent = /escalat|breach|overdue|missed|failed/i.test(subject);
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${linkify(esc(p)).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return shell({
    accent: urgent ? "#c5221f" : "#0b57d0",
    eyebrow: urgent ? "Action required" : "Notification",
    heading: subject,
    inner: paragraphs,
  });
}
