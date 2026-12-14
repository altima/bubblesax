"use strict";
/* ================================================================
 *  store.js – Konten-Verwaltung (Multi-Account) + Avatar-Helfer
 *
 *  "Angemeldet bleiben" → Konto in localStorage (überlebt Neustart).
 *  Ohne Haken          → sessionStorage (nur bis Tab geschlossen wird).
 *  Gespeichert werden E-Mail, optional Passwort/Trust-Token und die
 *  zuletzt gültige session_id, damit die Sitzung fortgesetzt werden kann.
 * ================================================================ */
const AV_COLORS = ["#0f766e", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#059669", "#0891b2", "#9333ea", "#e11d48", "#4f46e5"];
function avColor(email) { let h = 0; for (const c of email || "") h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV_COLORS[h % AV_COLORS.length]; }
function initials(name) {
  const p = (name || "").trim().split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : (p[0]?.[1] || ""))).toUpperCase() || "?";
}

const Store = {
  KEY: "lernsax_accounts",
  load() {
    try {
      const a = JSON.parse(localStorage.getItem(this.KEY) || "[]");
      const b = JSON.parse(sessionStorage.getItem(this.KEY) || "[]");
      const map = new Map(); [...a, ...b].forEach(x => map.set(x.email.toLowerCase(), x));
      return [...map.values()];
    } catch (_) { return []; }
  },
  save(list) {
    const persist = list.filter(a => a.remember), session = list.filter(a => !a.remember);
    localStorage.setItem(this.KEY, JSON.stringify(persist));
    sessionStorage.setItem(this.KEY, JSON.stringify(session));
  },
  upsert(acc) { const list = this.load().filter(a => a.email.toLowerCase() !== acc.email.toLowerCase()); list.push(acc); this.save(list); },
  remove(email) { this.save(this.load().filter(a => a.email.toLowerCase() !== email.toLowerCase())); },
  get(email) { return this.load().find(a => a.email.toLowerCase() === (email || "").toLowerCase()); },
  activeEmail() { return localStorage.getItem("lernsax_active") || ""; },
  setActive(email) { localStorage.setItem("lernsax_active", email); },
};
