/**
 * Business time zone. Every time a customer or agent types ("2 PM", "tomorrow at 10") is read as
 * wall-clock time here, independent of the server's or the model's time zone. Client-safe.
 */
export const APP_TZ =
  (typeof process !== "undefined" && process.env?.APP_TIMEZONE) || "Asia/Kolkata";

function parts(d: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(d);
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: n("year"), mo: n("month"), d: n("day"), h: n("hour") % 24, mi: n("minute"), s: n("second") };
}

/** Offset of `tz` from UTC at instant `d`, in minutes (IST = +330). */
export function tzOffsetMinutes(d: Date, tz = APP_TZ): number {
  const p = parts(d, tz);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - d.getTime()) / 60000);
}

/** The instant that is `h:m` wall-clock in `tz`, `dayOffset` days after `base`'s date in `tz`. */
export function zonedTime(base: Date, dayOffset: number, h: number, m: number, tz = APP_TZ): Date {
  const p = parts(base, tz);
  const guess = Date.UTC(p.y, p.mo - 1, p.d + dayOffset, h, m, 0, 0);
  return new Date(guess - tzOffsetMinutes(new Date(guess), tz) * 60000);
}

/** Hour of day (0-23) of `d` in `tz`. */
export function zonedHour(d: Date, tz = APP_TZ): number {
  return parts(d, tz).h;
}

/** "2026-12-06T14:00:00+05:30" */
export function isoWithOffset(d: Date, tz = APP_TZ): string {
  const off = tzOffsetMinutes(d, tz);
  const p = parts(d, tz);
  const z = (x: number, w = 2) => String(Math.abs(x)).padStart(w, "0");
  return `${p.y}-${z(p.mo)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}:${z(p.s)}${off >= 0 ? "+" : "-"}${z(Math.trunc(off / 60))}:${z(off % 60)}`;
}

const FIXED_LABELS: Record<string, string> = {
  "Asia/Kolkata": "IST", "Asia/Calcutta": "IST", "Etc/GMT+5": "EST", "Etc/GMT+6": "CST", "Etc/GMT+7": "MST",
  "Etc/GMT+8": "PST", "Etc/GMT-1": "CET", "Etc/GMT-2": "CEST", "Etc/GMT-10": "AEST", UTC: "UTC",
  "Asia/Singapore": "SGT", "Asia/Tokyo": "JST",
};

/** Zone abbreviations customers type -> time zone. Standard-time abbreviations are fixed offsets. */
const ZONE_WORDS: Record<string, string> = {
  EST: "Etc/GMT+5", EDT: "America/New_York", ET: "America/New_York",
  CST: "Etc/GMT+6", CDT: "America/Chicago", CT: "America/Chicago",
  MST: "Etc/GMT+7", MDT: "America/Denver", MT: "America/Denver",
  PST: "Etc/GMT+8", PDT: "America/Los_Angeles", PT: "America/Los_Angeles",
  UTC: "UTC", GMT: "UTC", IST: "Asia/Kolkata", CET: "Etc/GMT-1", CEST: "Etc/GMT-2",
  BST: "Europe/London", SGT: "Asia/Singapore", JST: "Asia/Tokyo", AEST: "Etc/GMT-10",
  "US/PACIFIC": "America/Los_Angeles", "US/EASTERN": "America/New_York", "US/CENTRAL": "America/Chicago",
};

/** Time zone named right after a clock time ("2 PM EST", "15:00 UTC", "3:00 PM PST (UTC-8)"), else null. */
export function detectTimeZone(text: string): { tz: string; label: string } | null {
  const m = text.match(
    /\d\s*(?:[ap]\.?\s?m\.?)?\s*\(?\s*(US\/(?:Pacific|Eastern|Central)|EST|EDT|ET|CST|CDT|CT|MST|MDT|MT|PST|PDT|PT|UTC|GMT|IST|CET|CEST|BST|SGT|JST|AEST)\b/i
  );
  if (!m) return null;
  const key = m[1].toUpperCase();
  const tz = ZONE_WORDS[key];
  return tz ? { tz, label: tzLabel(tz) } : null;
}

export function tzLabel(tz = APP_TZ): string {
  if (FIXED_LABELS[tz]) return FIXED_LABELS[tz];
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date());
  return p.find((x) => x.type === "timeZoneName")?.value ?? tz;
}

const asDate = (x: Date | string) => (typeof x === "string" ? new Date(x) : x);

/** "2:00 PM IST" */
export function fmtTime(x: Date | string, tz = APP_TZ, withZone = true): string {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(asDate(x));
  return withZone ? `${s} ${tzLabel(tz)}` : s;
}

/** "Sun, Dec 6, 2:00 PM IST" */
export function fmtDateTime(x: Date | string, tz = APP_TZ): string {
  const s = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(asDate(x));
  return `${s} ${tzLabel(tz)}`;
}

/** "Sun, Dec 6" */
export function fmtDay(x: Date | string, tz = APP_TZ): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(asDate(x));
}

/** "Sun, Dec 6 · 2:00 – 2:30 PM IST" */
export function fmtRange(start: Date | string, end: Date | string, tz = APP_TZ): string {
  return `${fmtDay(start, tz)} · ${fmtTime(start, tz, false)} – ${fmtTime(end, tz)}`;
}
