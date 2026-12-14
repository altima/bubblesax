"use strict";
/* ================================================================
 *  ics.js – minimaler iCalendar-Parser (VEVENT) für calendar.ics
 *  Kein Anspruch auf vollständige RFC-5545-Abdeckung; deckt die von
 *  LernSax exportierten Termine ab. Wiederholungen (RRULE) werden
 *  nicht expandiert, der Termin wird an seinem DTSTART angezeigt.
 * ================================================================ */
function parseICS(text) {
  // Zeilen entfalten (Fortsetzungen beginnen mit Space/Tab)
  const lines = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { cur = {}; continue; }
    if (line === "END:VEVENT") { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    let key = line.slice(0, idx);
    const val = line.slice(idx + 1);
    const params = {};
    const semi = key.indexOf(";");
    if (semi >= 0) {
      key.slice(semi + 1).split(";").forEach(p => { const [a, b] = p.split("="); params[a] = b; });
      key = key.slice(0, semi);
    }
    cur[key] = { val, params };
  }
  return events.map(normalizeEvent).filter(Boolean);
}

function parseICSDate(field) {
  if (!field) return null;
  const v = field.val, p = field.params || {};
  if (p.VALUE === "DATE" || /^\d{8}$/.test(v)) {
    return { date: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(v);
  if (m) {
    const [, Y, Mo, D, H, Mi, Sx, Z] = m;
    const d = Z
      ? new Date(Date.UTC(+Y, +Mo - 1, +D, +H, +Mi, +Sx))
      : new Date(+Y, +Mo - 1, +D, +H, +Mi, +Sx);
    return { date: d, allDay: false };
  }
  const dd = new Date(v);
  return isNaN(dd) ? null : { date: dd, allDay: false };
}

function icsUnescape(s) {
  return (s || "").replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function normalizeEvent(e) {
  const start = parseICSDate(e.DTSTART);
  if (!start) return null;
  const end = parseICSDate(e.DTEND);
  return {
    summary: icsUnescape(e.SUMMARY && e.SUMMARY.val) || "(ohne Titel)",
    location: icsUnescape(e.LOCATION && e.LOCATION.val) || "",
    description: icsUnescape(e.DESCRIPTION && e.DESCRIPTION.val) || "",
    start: start.date,
    end: end ? end.date : null,
    allDay: start.allDay,
    rrule: (e.RRULE && e.RRULE.val) || ""
  };
}
