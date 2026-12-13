/** Calendar / Meet actions (Calendar advanced service v3). */

var SLOT_MIN_ = 30;
var BIZ_START_ = 9;
var BIZ_END_ = 18;

function tz_() { return Session.getScriptTimeZone(); }

function localParts_(d) {
  var tz = tz_();
  return {
    h: Number(Utilities.formatDate(d, tz, 'H')),
    m: Number(Utilities.formatDate(d, tz, 'm')),
    dow: Number(Utilities.formatDate(d, tz, 'u')), // 1=Mon..7=Sun
    day: Utilities.formatDate(d, tz, 'yyyy-MM-dd')
  };
}

function inBusinessHours_(start, end) {
  var s = localParts_(start), e = localParts_(new Date(end.getTime() - 1000));
  if (s.dow > 5 || s.day !== e.day) return false;
  return s.h >= BIZ_START_ && (e.h < BIZ_END_);
}

function clean_(emails) {
  return (emails || []).map(function (e) { return String(e).trim().toLowerCase(); }).filter(Boolean);
}

function freeBusy_(p) {
  requireParams_(p, ['emails', 'startISO', 'endISO']);
  var emails = clean_(p.emails);
  if (!emails.length) throw new Error('emails must not be empty');
  var start = toDate_(p.startISO, 'startISO'), end = toDate_(p.endISO, 'endISO');
  if (end <= start) throw new Error('endISO must be after startISO');
  var extEnd = new Date(end.getTime() + 7 * 24 * 3600 * 1000);
  var res = Calendar.Freebusy.query({
    timeMin: start.toISOString(), timeMax: extEnd.toISOString(),
    items: emails.map(function (e) { return { id: e }; })
  });
  var busyAll = {}, busyOut = {}, errors = {};
  emails.forEach(function (e) {
    var c = (res.calendars || {})[e] || {};
    if (c.errors && c.errors.length) errors[e] = c.errors.map(function (x) { return x.reason; });
    var blocks = (c.busy || []).map(function (b) { return { startISO: new Date(b.start).toISOString(), endISO: new Date(b.end).toISOString() }; });
    busyAll[e] = blocks;
    busyOut[e] = blocks.filter(function (b) { return new Date(b.startISO) < end; });
  });
  var all = [];
  emails.forEach(function (e) { busyAll[e].forEach(function (b) { all.push([new Date(b.startISO).getTime(), new Date(b.endISO).getTime()]); }); });

  function isFree(s, e) {
    for (var i = 0; i < all.length; i++) if (s < all[i][1] && e > all[i][0]) return false;
    return true;
  }
  function scan(from, to, limit, out) {
    var step = SLOT_MIN_ * 60000;
    var t = Math.ceil(Math.max(from, Date.now()) / step) * step;
    for (; t + step <= to && out.length < limit; t += step) {
      var s = new Date(t), e = new Date(t + step);
      if (inBusinessHours_(s, e) && isFree(t, t + step)) out.push({ startISO: s.toISOString(), endISO: e.toISOString() });
    }
    return out;
  }
  var slots = scan(start.getTime(), end.getTime(), 3, []);
  if (!slots.length) {
    // fall back to the next business day that has availability
    var tAfter = scan(end.getTime(), extEnd.getTime(), 200, []);
    if (tAfter.length) {
      var day = localParts_(new Date(tAfter[0].startISO)).day;
      slots = tAfter.filter(function (s) { return localParts_(new Date(s.startISO)).day === day; }).slice(0, 3);
    }
  }
  var data = { busy: busyOut, proposedSlots: slots, timeZone: tz_() };
  if (Object.keys(errors).length) data.errors = errors;
  return data;
}

function meetLinkOf_(ev) {
  if (ev.hangoutLink) return ev.hangoutLink;
  var eps = ev.conferenceData && ev.conferenceData.entryPoints;
  if (eps) for (var i = 0; i < eps.length; i++) if (eps[i].entryPointType === 'video' && eps[i].uri) return eps[i].uri;
  return null;
}

function evTime_(t) { return t ? new Date(t.dateTime || t.date).toISOString() : null; }

function attendeeEmails_(ev) {
  var set = {};
  (ev.attendees || []).forEach(function (a) { if (a.email) set[a.email.toLowerCase()] = true; });
  if (ev.organizer && ev.organizer.email) set[ev.organizer.email.toLowerCase()] = true;
  return Object.keys(set);
}

function shapeEvent_(ev, reason) {
  return {
    id: ev.id, title: ev.summary || '', startISO: evTime_(ev.start), endISO: evTime_(ev.end),
    meetLink: meetLinkOf_(ev), attendees: attendeeEmails_(ev), matchReason: reason
  };
}

function listEvents_(opts) {
  var items = [], token = null, pages = 0;
  do {
    var o = {}; for (var k in opts) o[k] = opts[k];
    if (token) o.pageToken = token;
    var r = Calendar.Events.list('primary', o);
    items = items.concat(r.items || []);
    token = r.nextPageToken; pages++;
  } while (token && pages < 5);
  return items;
}

/** Returns {found, event, raw}; raw is internal only. */
function findMeetingInternal_(p) {
  requireParams_(p, ['windowStartISO', 'windowEndISO']);
  var attendees = clean_(p.attendees);
  var caseId = p.caseId ? String(p.caseId).toLowerCase() : '';
  var items = listEvents_({
    timeMin: toDate_(p.windowStartISO, 'windowStartISO').toISOString(),
    timeMax: toDate_(p.windowEndISO, 'windowEndISO').toISOString(),
    singleEvents: true, orderBy: 'startTime', maxResults: 250, showDeleted: false
  });
  for (var i = 0; i < items.length; i++) {
    var ev = items[i];
    if (ev.status === 'cancelled' || !meetLinkOf_(ev)) continue;
    var present = attendeeEmails_(ev);
    var allThere = attendees.length > 0 && attendees.every(function (a) { return present.indexOf(a) !== -1; });
    var hay = ((ev.summary || '') + ' ' + (ev.description || '')).toLowerCase();
    var caseHit = !!caseId && hay.indexOf(caseId) !== -1;
    if (p.requireCase && !caseHit) continue;
    if (allThere || caseHit) {
      var reason = allThere && caseHit ? 'attendees+caseId' : allThere ? 'attendees' : 'caseId';
      return { found: true, event: shapeEvent_(ev, reason), raw: ev };
    }
  }
  return { found: false, event: null, raw: null };
}

function findMeeting_(p) {
  var r = findMeetingInternal_(p);
  return { found: r.found, event: r.event };
}

function createMeeting_(p) {
  requireParams_(p, ['title', 'startISO', 'endISO', 'attendees', 'caseId']);
  var start = toDate_(p.startISO, 'startISO'), end = toDate_(p.endISO, 'endISO');
  if (end <= start) throw new Error('endISO must be after startISO');
  var attendees = clean_(p.attendees);
  var day = 24 * 3600 * 1000;
  // Idempotency: same caseId + attendees already scheduled?
  var existing = findMeetingInternal_({
    attendees: attendees, caseId: p.caseId, requireCase: true,
    windowStartISO: new Date(start.getTime() - 14 * day).toISOString(),
    windowEndISO: new Date(end.getTime() + 14 * day).toISOString()
  });
  if (existing.found) {
    return { eventId: existing.event.id, meetLink: existing.event.meetLink, htmlLink: existing.raw.htmlLink, deduped: true,
      startISO: existing.event.startISO, endISO: existing.event.endISO };
  }
  var tag = '[' + String(p.caseId).toUpperCase() + ']';
  var title = p.title.toUpperCase().indexOf(tag) === -1 ? tag + ' ' + p.title : p.title;
  var resource = {
    summary: title,
    description: (p.description || '') + '\n\nCase: ' + p.caseId,
    start: { dateTime: start.toISOString(), timeZone: tz_() },
    end: { dateTime: end.toISOString(), timeZone: tz_() },
    attendees: attendees.map(function (e) { return { email: e }; }),
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
  };
  if (isDryRun_()) {
    return { dryRun: true, wouldCreate: resource, eventId: null, meetLink: null, htmlLink: null };
  }
  var ev = Calendar.Events.insert(resource, 'primary', { conferenceDataVersion: 1, sendUpdates: 'all' });
  if (!meetLinkOf_(ev)) {
    Utilities.sleep(2000);
    ev = Calendar.Events.get('primary', ev.id, { conferenceDataVersion: 1 });
  }
  return { eventId: ev.id, meetLink: meetLinkOf_(ev), htmlLink: ev.htmlLink, deduped: false };
}

function listRecentEvents_(p) {
  requireParams_(p, ['sinceISO']);
  var since = toDate_(p.sinceISO, 'sinceISO');
  var items = listEvents_({
    updatedMin: since.toISOString(), singleEvents: true, showDeleted: true, maxResults: 100,
    timeMin: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  });
  var out = [];
  items.forEach(function (ev) {
    var link = meetLinkOf_(ev);
    if (!link) return;
    var e = shapeEvent_(ev, null);
    delete e.matchReason;
    e.description = ev.description || '';
    e.caseId = extractCaseId_(e.title) || extractCaseId_(e.description);
    e.status = ev.status;
    e.createdISO = ev.created || null;
    e.updatedISO = ev.updated || null;
    e.organizer = ev.organizer && ev.organizer.email ? ev.organizer.email.toLowerCase() : null;
    out.push(e);
  });
  return out;
}

/** Reschedules an existing event (by eventId, else by caseId), keeping its Meet link. */
function updateMeeting_(p) {
  requireParams_(p, ['startISO', 'endISO']);
  if (!p.eventId && !p.caseId) throw new Error('Missing param: eventId or caseId');
  var start = toDate_(p.startISO, 'startISO'), end = toDate_(p.endISO, 'endISO');
  if (end <= start) throw new Error('endISO must be after startISO');
  var ev;
  if (p.eventId) {
    try { ev = Calendar.Events.get('primary', p.eventId, { conferenceDataVersion: 1 }); } catch (e) { ev = null; }
    if (!ev || ev.status === 'cancelled') throw new Error('No event found for eventId ' + p.eventId);
  } else {
    var day = 24 * 3600 * 1000;
    var found = findMeetingInternal_({
      attendees: [], caseId: p.caseId, requireCase: true,
      windowStartISO: new Date(start.getTime() - 14 * day).toISOString(),
      windowEndISO: new Date(end.getTime() + 14 * day).toISOString()
    });
    if (!found.found) throw new Error('No meeting found for caseId ' + p.caseId);
    ev = found.raw;
  }
  var prevStart = evTime_(ev.start), prevEnd = evTime_(ev.end);
  var patch = { start: { dateTime: start.toISOString(), timeZone: tz_() }, end: { dateTime: end.toISOString(), timeZone: tz_() } };
  if (p.reason) patch.description = (ev.description || "") + ' Rescheduled: ' + p.reason;
  if (isDryRun_()) {
    return { dryRun: true, wouldUpdate: patch, eventId: ev.id, meetLink: meetLinkOf_(ev), htmlLink: ev.htmlLink,
      previousStartISO: prevStart, previousEndISO: prevEnd, startISO: start.toISOString(), endISO: end.toISOString() };
  }
  var upd = Calendar.Events.patch(patch, 'primary', ev.id, { sendUpdates: 'all', conferenceDataVersion: 1 });
  return { eventId: upd.id, meetLink: meetLinkOf_(upd) || meetLinkOf_(ev), htmlLink: upd.htmlLink,
    previousStartISO: prevStart, previousEndISO: prevEnd, startISO: evTime_(upd.start), endISO: evTime_(upd.end), updated: true };
}
