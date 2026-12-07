/**
 * Call Me Alert Assistant - Google Workspace integration layer.
 * Router: all requests are JSON POST {token, action, params}.
 * Response: {ok:true,data:...} | {ok:false,error:"..."}
 */

var ACTIONS = {
  listSupportMessages: function (p) { return listSupportMessages_(p); },
  createDraft: function (p) { return createDraft_(p); },
  sendEmail: function (p) { return sendEmail_(p); },
  freeBusy: function (p) { return freeBusy_(p); },
  findMeeting: function (p) { return findMeeting_(p); },
  createMeeting: function (p) { return createMeeting_(p); },
  updateMeeting: function (p) { return updateMeeting_(p); },
  listRecentEvents: function (p) { return listRecentEvents_(p); },
  sendAgentCard: function (p) { return sendAgentCard_(p); },
  sendManagerBrief: function (p) { return sendManagerBrief_(p); },
  sendChatText: function (p) { return sendChatText_(p); },
  appendAudit: function (p) { return appendAudit_(p); },
  upsertLedgerRow: function (p) { return upsertLedgerRow_(p); },
  getSlaPolicy: function (p) { return getSlaPolicy_(p); },
  getEscalationDirectory: function (p) { return getEscalationDirectory_(p); }
};

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw) return jsonOut_({ ok: false, error: 'Empty request body' });
    var req;
    try { req = JSON.parse(raw); } catch (err) { return jsonOut_({ ok: false, error: 'Invalid JSON' }); }
    if (!checkToken_(req.token)) return jsonOut_({ ok: false, error: 'Unauthorized' });
    var fn = ACTIONS[req.action];
    if (!fn || !Object.prototype.hasOwnProperty.call(ACTIONS, req.action)) {
      return jsonOut_({ ok: false, error: 'Unknown action: ' + String(req.action) });
    }
    try {
      return jsonOut_({ ok: true, data: fn(req.params || {}) });
    } catch (err2) {
      return jsonOut_({ ok: false, error: String(err2 && err2.message ? err2.message : err2) });
    }
  } catch (err3) {
    return jsonOut_({ ok: false, error: String(err3 && err3.message ? err3.message : err3) });
  }
}

/** Health check only. No data, no token needed, nothing sensitive. */
function doGet(e) {
  return jsonOut_({ ok: true, data: { service: 'call-me-alert-apps-script', status: 'up', actions: Object.keys(ACTIONS) } });
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Compares in time proportional to the longer string, without early exit. */
function checkToken_(provided) {
  var expected = getProp_('API_TOKEN', '');
  if (!expected || typeof provided !== 'string') return false;
  var diff = expected.length ^ provided.length;
  var n = Math.max(expected.length, provided.length);
  for (var i = 0; i < n; i++) {
    diff |= (expected.charCodeAt(i % expected.length) ^ provided.charCodeAt(i % provided.length));
  }
  return diff === 0;
}

// ---------- shared helpers ----------

function requireParams_(p, names) {
  for (var i = 0; i < names.length; i++) {
    var v = p[names[i]];
    if (v === undefined || v === null || v === '') throw new Error('Missing param: ' + names[i]);
  }
}

function toDate_(iso, name) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) throw new Error('Invalid ISO date for ' + name + ': ' + iso);
  return d;
}

function escapeHtml_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function hmacHex_(message) {
  var key = getProp_('API_TOKEN', '');
  if (!key) throw new Error('API_TOKEN not set');
  var bytes = Utilities.computeHmacSha256Signature(message, key);
  return bytes.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b) & 0xff).toString(16)).slice(-2); }).join('');
}

/** Signed HITL link: sig = HMAC-SHA256(alertId + op, API_TOKEN) hex. */
function signedActionUrl_(alertId, op, extra) {
  var base = (getProp_('NEXT_APP_URL', '') || '').replace(/\/+$/, '');
  if (!base) throw new Error('NEXT_APP_URL not set');
  var url = base + '/api/callbacks/action?alertId=' + encodeURIComponent(alertId) +
    '&op=' + encodeURIComponent(op) + '&sig=' + hmacHex_(String(alertId) + String(op));
  return extra ? url + extra : url;
}

function extractCaseId_(text) {
  var m = /CASE-\d+/i.exec(text || '');
  return m ? m[0].toUpperCase() : null;
}
