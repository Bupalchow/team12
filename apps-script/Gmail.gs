/** Gmail actions. */

var MAX_THREADS_ = 50;
var MAX_BODY_ = 4000;

function parseAddresses_(s) {
  if (!s) return [];
  var out = [];
  var re = /[A-Z0-9._%+\-']+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi;
  var m;
  while ((m = re.exec(s)) !== null) out.push(m[0].toLowerCase());
  return out;
}

function internalSets_() {
  var domains = getConfig_().internalDomains.slice();
  var emails = {};
  try {
    var me = Session.getEffectiveUser().getEmail();
    if (me) { emails[me.toLowerCase()] = true; if (!domains.length) domains.push(me.split('@')[1].toLowerCase()); }
  } catch (e) { /* scope may be missing; ignore */ }
  try {
    getEscalationDirectory_().forEach(function (r) {
      if (r.agentEmail) emails[r.agentEmail.toLowerCase()] = true;
      if (r.managerEmail) emails[r.managerEmail.toLowerCase()] = true;
    });
  } catch (e2) { /* sheet not set up */ }
  return { domains: domains, emails: emails };
}

function isInternal_(addr, sets) {
  if (!addr) return false;
  if (sets.emails[addr]) return true;
  var d = addr.split('@')[1];
  return !!d && sets.domains.indexOf(d) !== -1;
}

/** Strips quoted reply history and signatures-ish noise; plain text. */
function stripQuoted_(text) {
  var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (/^\s*>/.test(l)) continue;
    if (/^\s*On .{5,200}wrote:\s*$/i.test(l)) break;
    if (/^\s*On .{5,200}$/i.test(l) && i + 1 < lines.length && /wrote:\s*$/i.test(lines[i + 1])) break;
    if (/^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}/i.test(l)) break;
    if (/^\s*_{5,}\s*$/.test(l)) break;
    if (/^\s*From:\s.+/i.test(l) && i + 1 < lines.length && /^\s*(Sent|Date):/i.test(lines[i + 1])) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function listSupportMessages_(p) {
  p = p || {};
  requireParams_(p, ['sinceISO']);
  var since = toDate_(p.sinceISO, 'sinceISO');
  var label = p.label || getConfig_().supportLabel;
  var q = 'label:"' + String(label).replace(/"/g, '') + '" after:' + Math.floor(since.getTime() / 1000);
  var threads = GmailApp.search(q, 0, MAX_THREADS_);
  var sets = internalSets_();
  var out = [];
  threads.forEach(function (t) {
    var subjectThread = t.getFirstMessageSubject();
    t.getMessages().forEach(function (m) {
      var d = m.getDate();
      if (d.getTime() < since.getTime()) return;
      var from = m.getFrom();
      var fromAddr = parseAddresses_(from)[0] || '';
      var subject = m.getSubject() || subjectThread || '';
      var plain = m.getPlainBody() || '';
      var body = stripQuoted_(plain).substring(0, MAX_BODY_);
      out.push({
        messageId: m.getId(),
        threadId: t.getId(),
        caseId: extractCaseId_(subject) || extractCaseId_(body),
        subject: subject,
        from: from,
        to: m.getTo(),
        cc: m.getCc(),
        date: d.toISOString(),
        direction: isInternal_(fromAddr, sets) ? 'outbound' : 'inbound',
        body: body
      });
    });
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out;
}

function createDraft_(p) {
  requireParams_(p, ['to', 'subject', 'body']);
  var draft;
  if (p.threadId) {
    var t = GmailApp.getThreadById(p.threadId);
    if (!t) throw new Error('Thread not found: ' + p.threadId);
    draft = t.createDraftReply(p.body, { to: p.to });
  } else {
    draft = GmailApp.createDraft(p.to, p.subject, p.body);
  }
  var msg = draft.getMessage();
  return { draftId: draft.getId(), threadId: msg.getThread().getId(), messageId: msg.getId() };
}

function sendEmail_(p) {
  requireParams_(p, ['to', 'subject', 'body']);
  var opts = { name: 'Call Me Alert Assistant' };
  if (p.cc) opts.cc = p.cc;
  var html = p.htmlBody || ('<div style="font-family:Arial,sans-serif;white-space:pre-wrap">' + escapeHtml_(p.body) + '</div>');
  opts.htmlBody = html;
  if (isDryRun_()) {
    return { dryRun: true, wouldSend: { to: p.to, cc: p.cc || null, subject: p.subject, body: p.body, htmlBody: html } };
  }
  GmailApp.sendEmail(p.to, p.subject, p.body, opts);
  return { sent: true, to: p.to, subject: p.subject };
}
