/** Manual tests: run from the editor. Set Script Property dryRun=true to avoid side effects. */

function testFreeBusy() {
  var me = Session.getEffectiveUser().getEmail();
  var s = new Date(), e = new Date(s.getTime() + 24 * 3600 * 1000);
  Logger.log(JSON.stringify(freeBusy_({ emails: [me], startISO: s.toISOString(), endISO: e.toISOString() }), null, 2));
}

function testCreateMeeting() {
  var me = Session.getEffectiveUser().getEmail();
  var s = new Date(Date.now() + 2 * 3600 * 1000), e = new Date(s.getTime() + 30 * 60000);
  Logger.log(JSON.stringify(createMeeting_({
    title: 'Test callback', description: 'Created by testCreateMeeting', startISO: s.toISOString(), endISO: e.toISOString(),
    attendees: [me], caseId: 'CASE-0000'
  }), null, 2));
}

function testChatCard() {
  var s = new Date(Date.now() + 3600 * 1000);
  Logger.log(JSON.stringify(sendAgentCard_({ alert: {
    alertId: 'test-' + Date.now(), caseId: 'CASE-0000', severity: 'P2', direction: 'client_request',
    quote: 'Can someone call me back by 3pm?', deadlineISO: s.toISOString(), reasoning: 'Client asked for a call by 3pm today.',
    proposedSlots: [{ startISO: s.toISOString(), endISO: new Date(s.getTime() + 1800000).toISOString() }]
  } }), null, 2));
}

function testEmail() {
  var me = Session.getEffectiveUser().getEmail();
  Logger.log(JSON.stringify(sendEmail_({ to: me, subject: 'Call Me Alert test', body: 'Test email from Apps Script.' }), null, 2));
}

function testListMessages() {
  Logger.log(JSON.stringify(listSupportMessages_({ sinceISO: new Date(Date.now() - 24 * 3600 * 1000).toISOString() }), null, 2));
}

function testUpdateMeeting() {
  // Safe with dryRun=true. Needs an existing event for CASE-0000 (see testCreateMeeting).
  var s = new Date(Date.now() + 26 * 3600 * 1000), e = new Date(s.getTime() + 30 * 60000);
  Logger.log(JSON.stringify(updateMeeting_({ caseId: 'CASE-0000', startISO: s.toISOString(), endISO: e.toISOString(), reason: 'test reschedule' }), null, 2));
}
