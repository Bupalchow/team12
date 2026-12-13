/** Google Chat webhook actions (Card v2) and manager escalation. */

function webhookUrl_(which) {
  var cfg = getConfig_();
  var url = which === 'manager' ? cfg.chatWebhookManager : which === 'agent' ? cfg.chatWebhookAgent : '';
  if (!url) throw new Error('Webhook not configured for: ' + which);
  return url;
}

function postChat_(url, payload) {
  if (isDryRun_()) return { dryRun: true, wouldPost: payload };
  var res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('Chat webhook HTTP ' + code);
  var name = null;
  try { name = JSON.parse(res.getContentText()).name || null; } catch (e) { /* ignore */ }
  return { posted: true, messageName: name };
}

function kv_(label, value, icon) {
  var w = { decoratedText: { topLabel: label, text: escapeHtml_(value === undefined || value === null || value === '' ? '-' : value), wrapText: true } };
  if (icon) w.decoratedText.startIcon = { knownIcon: icon };
  return w;
}

function linkBtn_(text, url) {
  return { text: text, onClick: { openLink: { url: url } } };
}

function directionLabel_(d) {
  var s = String(d || '').toLowerCase();
  if (s.indexOf('client') !== -1 || s === 'inbound') return 'Client Request';
  if (s.indexOf('agent') !== -1 || s === 'outbound') return 'Agent Promise';
  return String(d || '-');
}

function sendAgentCard_(p) {
  var a = p.alert;
  if (!a || !a.alertId) throw new Error('Missing param: alert.alertId');
  var slots = (a.proposedSlots || []).map(function (s) {
    var st = new Date(s.startISO || s.start), en = new Date(s.endISO || s.end);
    var tz = tz_();
    return Utilities.formatDate(st, tz, 'EEE MMM d, HH:mm') + ' - ' + Utilities.formatDate(en, tz, 'HH:mm z');
  }).join('<br>') || 'None proposed';
  var card = {
    header: { title: 'Call-me alert: ' + (a.caseId || 'no case'), subtitle: 'Severity ' + (a.severity || '-') + ' | ' + directionLabel_(a.direction) },
    sections: [
      { header: 'Details', widgets: [
        kv_('Case', a.caseId, 'BOOKMARK'), kv_('Severity', a.severity, 'STAR'), kv_('Direction', directionLabel_(a.direction), 'PERSON')
      ] },
      { header: 'Exact quote', widgets: [{ textParagraph: { text: '<i>"' + escapeHtml_(a.quote) + '"</i>' } }] },
      { header: 'Deadline', widgets: [
        kv_('Extracted deadline', a.deadlineISO, 'CLOCK'),
        { textParagraph: { text: escapeHtml_(a.reasoning || '') } }
      ] },
      { header: 'Proposed slots', widgets: [{ textParagraph: { text: slots } }] },
      { widgets: [{ buttonList: { buttons: [
        linkBtn_('Approve & Send Invite', signedActionUrl_(a.alertId, 'approve')),
        linkBtn_('Edit Time', signedActionUrl_(a.alertId, 'edit')),
        linkBtn_('Dismiss', signedActionUrl_(a.alertId, 'dismiss'))
      ] } }] }
    ]
  };
  return postChat_(webhookUrl_('agent'), { cardsV2: [{ cardId: 'alert-' + a.alertId, card: card }] });
}

function lookupManager_(agentEmail) {
  if (!agentEmail) return null;
  var rows = getEscalationDirectory_();
  for (var i = 0; i < rows.length; i++) if (rows[i].agentEmail.toLowerCase() === String(agentEmail).toLowerCase()) return rows[i];
  return null;
}

/**
 * brief: {alertId, caseId, agentEmail, managerEmail?, clientEmail?, quote, deadlineISO,
 *         minutesOverdue, agentAvailability (string|string[]), summary?,
 *         reassignmentOptions:[{label, email?, url?}]}
 */
function sendManagerBrief_(p) {
  var b = p.brief;
  if (!b) throw new Error('Missing param: brief');
  var dirRow = lookupManager_(b.agentEmail);
  var managerEmail = b.managerEmail || (dirRow && dirRow.managerEmail);
  var availability = Array.isArray(b.agentAvailability) ? b.agentAvailability.join('; ') : (b.agentAvailability || 'Unknown');
  var options = (b.reassignmentOptions || []).map(function (o) {
    var url = o.url;
    if (!url && b.alertId && o.email) url = signedActionUrl_(b.alertId, 'reassign:' + o.email);
    return { label: o.label || o.email || 'Reassign', url: url };
  }).filter(function (o) { return o.url; });

  var card = {
    header: { title: 'ESCALATION: missed callback ' + (b.caseId || ''), subtitle: (b.minutesOverdue !== undefined ? b.minutesOverdue + ' min overdue' : 'Overdue') },
    sections: [
      { header: 'Case context', widgets: [
        kv_('Case', b.caseId, 'BOOKMARK'), kv_('Agent', b.agentEmail, 'PERSON'), kv_('Client', b.clientEmail, 'EMAIL'),
        { textParagraph: { text: '<i>"' + escapeHtml_(b.quote) + '"</i>' } }, { textParagraph: { text: escapeHtml_(b.summary || '') } }
      ] },
      { header: 'Timing', widgets: [
        kv_('Missed deadline', b.deadlineISO, 'CLOCK'), kv_('Minutes overdue', b.minutesOverdue, 'STAR'), kv_('Agent availability', availability, 'DESCRIPTION')
      ] }
    ]
  };
  if (options.length) {
    card.sections.push({ header: 'Reassignment options', widgets: [{ buttonList: { buttons: options.map(function (o) { return linkBtn_(o.label, o.url); }) } }] });
  }
  var chat = postChat_(webhookUrl_('manager'), { cardsV2: [{ cardId: 'esc-' + (b.alertId || Date.now()), card: card }] });

  var subject = '[Escalation] ' + (b.caseId || '') + ' callback overdue by ' + (b.minutesOverdue !== undefined ? b.minutesOverdue : '?') + ' min';
  var text = [
    'Missed callback escalation', '',
    'Case: ' + (b.caseId || '-'), 'Agent: ' + (b.agentEmail || '-'), 'Client: ' + (b.clientEmail || '-'),
    'Quote: "' + (b.quote || '') + '"', 'Missed deadline: ' + (b.deadlineISO || '-'), 'Minutes overdue: ' + (b.minutesOverdue !== undefined ? b.minutesOverdue : '-'),
    'Agent availability: ' + availability, b.summary ? '\nSummary: ' + b.summary : '', '',
    'Reassignment options:'
  ].concat(options.length ? options.map(function (o) { return '- ' + o.label + ': ' + o.url; }) : ['- none']).join('\n');
  var html = '<div style="font-family:Arial,sans-serif"><h2>Missed callback escalation</h2><table cellpadding="4">' +
    [['Case', b.caseId], ['Agent', b.agentEmail], ['Client', b.clientEmail], ['Quote', b.quote], ['Missed deadline', b.deadlineISO],
      ['Minutes overdue', b.minutesOverdue], ['Agent availability', availability], ['Summary', b.summary]].map(function (r) {
      return '<tr><td><b>' + r[0] + '</b></td><td>' + escapeHtml_(r[1] === undefined ? '' : r[1]) + '</td></tr>';
    }).join('') + '</table><h3>Reassignment options</h3><ul>' +
    (options.map(function (o) { return '<li><a href="' + escapeHtml_(o.url) + '">' + escapeHtml_(o.label) + '</a></li>'; }).join('') || '<li>none</li>') + '</ul></div>';

  var email = null;
  if (managerEmail) email = sendEmail_({ to: managerEmail, subject: subject, body: text, htmlBody: html, cc: b.cc || '' });
  else email = { sent: false, reason: 'No manager email found' };
  return { chat: chat, email: email };
}

function sendChatText_(p) {
  requireParams_(p, ['webhook', 'text']);
  if (p.webhook !== 'agent' && p.webhook !== 'manager') throw new Error('webhook must be "agent" or "manager"');
  return postChat_(webhookUrl_(p.webhook), { text: String(p.text) });
}
