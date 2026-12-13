/** Time-driven push of Gmail/Calendar signals to the Next.js app. */

function installTriggers() {
  removeTriggers();
  ScriptApp.newTrigger('pushTick').timeBased().everyMinutes(1).create();
  Logger.log('Installed pushTick trigger (every 1 minute)');
}

function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'pushTick') ScriptApp.deleteTrigger(t);
  });
}

function pushTick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var cfg = getConfig_();
    if (!cfg.nextAppUrl || !cfg.nextAppToken) { console.warn('pushTick: NEXT_APP_URL / NEXT_APP_TOKEN not set'); return; }
    var props = PropertiesService.getScriptProperties();
    var startedAt = new Date();
    var sinceISO = props.getProperty('LAST_PUSH_ISO') || new Date(startedAt.getTime() - 10 * 60000).toISOString();
    var payload = { token: cfg.nextAppToken, sinceISO: sinceISO, newMessages: [], recentEvents: [] };
    try { payload.newMessages = listSupportMessages_({ sinceISO: sinceISO }); } catch (e) { console.error('messages: ' + e.message); payload.messagesError = e.message; }
    try { payload.recentEvents = listRecentEvents_({ sinceISO: sinceISO }); } catch (e2) { console.error('events: ' + e2.message); payload.eventsError = e2.message; }
    if (payload.messagesError || payload.eventsError) return; // do not advance cursor on partial failure
    var res = UrlFetchApp.fetch(cfg.nextAppUrl.replace(/\/+$/, '') + '/api/callbacks/tick', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    if (code >= 200 && code < 300) props.setProperty('LAST_PUSH_ISO', startedAt.toISOString());
    else console.error('pushTick: Next.js responded HTTP ' + code);
  } finally {
    lock.releaseLock();
  }
}
