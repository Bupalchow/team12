/** Sheets actions: audit log, callback ledger, SLA policy, escalation directory. */

function getSpreadsheet_() {
  var id = getProp_('SHEET_ID');
  if (!id) throw new Error('SHEET_ID not set; run setup()');
  return SpreadsheetApp.openById(id);
}

function getSheet_(name) {
  var sh = getSpreadsheet_().getSheetByName(name);
  if (!sh) throw new Error('Missing tab ' + name + '; run setup()');
  return sh;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function cellVal_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

function appendAudit_(p) {
  requireParams_(p, ['event']);
  return withLock_(function () {
    var ts = new Date().toISOString();
    getSheet_('Audit_Log').appendRow([ts, cellVal_(p.alertId), cellVal_(p.caseId), cellVal_(p.event), cellVal_(p.actor), cellVal_(p.detail)]);
    return { appended: true, timestamp: ts };
  });
}

function upsertLedgerRow_(p) {
  var alert = p.alert;
  if (!alert || !alert.alertId) throw new Error('Missing param: alert.alertId');
  return withLock_(function () {
    var sh = getSheet_('Callback_Ledger');
    var cols = SHEET_DEFS_.Callback_Ledger;
    var now = new Date().toISOString();
    var last = sh.getLastRow();
    var rowIdx = -1;
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(alert.alertId)) { rowIdx = i + 2; break; }
      }
    }
    var existing = rowIdx > 0 ? sh.getRange(rowIdx, 1, 1, cols.length).getValues()[0] : null;
    var row = cols.map(function (c, idx) {
      if (c === 'updatedAt') return now;
      if (c === 'createdAt') return (existing && existing[idx]) || alert.createdAt || now;
      if (alert[c] !== undefined && alert[c] !== null) return cellVal_(alert[c]);
      return existing ? existing[idx] : '';
    });
    if (rowIdx > 0) {
      sh.getRange(rowIdx, 1, 1, cols.length).setValues([row]);
      return { alertId: alert.alertId, op: 'updated', row: rowIdx };
    }
    sh.appendRow(row);
    return { alertId: alert.alertId, op: 'inserted', row: sh.getLastRow() };
  });
}

function sheetToObjects_(name) {
  var sh = getSheet_(name);
  var vals = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  var headers = vals[0];
  return vals.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = r[i] instanceof Date ? r[i].toISOString() : r[i]; });
    return o;
  });
}

function getSlaPolicy_() {
  return sheetToObjects_('SLA_Policy').map(function (r) { return { priority: String(r.priority), hours: Number(r.hours) }; });
}

function getEscalationDirectory_() {
  return sheetToObjects_('Escalation_Directory').map(function (r) {
    return { agentEmail: String(r.agentEmail), managerEmail: String(r.managerEmail), managerChatWebhook: String(r.managerChatWebhook || '') };
  });
}
