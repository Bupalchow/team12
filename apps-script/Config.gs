/** Script Properties access + one-time setup. */

var DEFAULTS_ = { SUPPORT_MAILBOX_LABEL: 'support' };

function getProp_(name, def) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  if (v === null || v === undefined || v === '') return def === undefined ? '' : def;
  return v;
}

function getConfig_() {
  return {
    apiToken: getProp_('API_TOKEN'),
    chatWebhookAgent: getProp_('CHAT_WEBHOOK_AGENT'),
    chatWebhookManager: getProp_('CHAT_WEBHOOK_MANAGER'),
    sheetId: getProp_('SHEET_ID'),
    supportLabel: getProp_('SUPPORT_MAILBOX_LABEL', DEFAULTS_.SUPPORT_MAILBOX_LABEL),
    nextAppUrl: getProp_('NEXT_APP_URL'),
    nextAppToken: getProp_('NEXT_APP_TOKEN'),
    internalDomains: getProp_('INTERNAL_DOMAINS').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean),
    dryRun: isDryRun_()
  };
}

function isDryRun_() {
  return String(getProp_('dryRun', 'false')).toLowerCase() === 'true';
}

var SHEET_DEFS_ = {
  SLA_Policy: ['priority', 'hours'],
  Escalation_Directory: ['agentEmail', 'managerEmail', 'managerChatWebhook'],
  Callback_Ledger: ['alertId', 'caseId', 'severity', 'direction', 'quote', 'deadlineISO', 'status',
    'agentEmail', 'clientEmail', 'meetLink', 'createdAt', 'updatedAt', 'resolvedBy'],
  Audit_Log: ['timestamp', 'alertId', 'caseId', 'event', 'actor', 'detail']
};

/**
 * Run once from the editor. Creates the spreadsheet (or reuses SHEET_ID),
 * ensures tabs with headers, seeds SLA_Policy, stores SHEET_ID, and sets
 * defaults for missing optional properties.
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss;
  var id = props.getProperty('SHEET_ID');
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create('Call Me Alert Assistant');
    props.setProperty('SHEET_ID', ss.getId());
  }
  Object.keys(SHEET_DEFS_).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = SHEET_DEFS_[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  var sla = ss.getSheetByName('SLA_Policy');
  if (sla.getLastRow() < 2) sla.getRange(2, 1, 3, 2).setValues([['P1', 1], ['P2', 4], ['P3', 24]]);
  var dir = ss.getSheetByName('Escalation_Directory');
  if (dir.getLastRow() < 2) dir.getRange(2, 1, 1, 3).setValues([['agent@example.com', 'manager@example.com', '']]);
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
  if (!props.getProperty('SUPPORT_MAILBOX_LABEL')) props.setProperty('SUPPORT_MAILBOX_LABEL', DEFAULTS_.SUPPORT_MAILBOX_LABEL);
  if (!props.getProperty('dryRun')) props.setProperty('dryRun', 'false');
  Logger.log('Setup complete. Spreadsheet: ' + ss.getUrl());
  return ss.getUrl();
}
