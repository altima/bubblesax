"use strict";
/* ================================================================
 *  dom.js – DOM-Helfer, Formatierung, Icons, Navigation
 * ================================================================ */
const $ = (s, r = document) => r.querySelector(s);

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) { if (k != null) e.append(k.nodeType ? k : document.createTextNode(k)); }
  return e;
};

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Text auf eine Zeile normalisieren und nach n Zeichen mit „…" kürzen. */
function clampText(s, n = 100) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n).trimEnd() + "…" : t;
}

function toast(msg, kind = "") {
  const t = el("div", { class: "toast " + kind }, msg);
  $("#toasts").append(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transition = ".3s"; setTimeout(() => t.remove(), 300); }, 2800);
}

/* ---------- date / size formatting ---------- */
function fmtDate(sec) {
  if (!sec) return "";
  const d = new Date(sec > 1e11 ? sec : sec * 1000);
  const now = new Date(), sameDay = d.toDateString() === now.toDateString();
  const yd = new Date(now); yd.setDate(now.getDate() - 1);
  if (sameDay) return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === yd.toDateString()) return "Gestern";
  if (now - d < 6 * 864e5) return d.toLocaleDateString("de-DE", { weekday: "short" });
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: d.getFullYear() !== now.getFullYear() ? "2-digit" : undefined });
}
function fmtDateFull(sec) {
  if (!sec) return "";
  return new Date(sec > 1e11 ? sec : sec * 1000).toLocaleString("de-DE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function fmtSize(n) {
  n = +n || 0;
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(0) + " KB";
  if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
  return (n / 1073741824).toFixed(2) + " GB";
}

/* ---------- icons ---------- */
const I = {
  home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V21h5v-6h4v6h5V9.5"/>',
  mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><path d="m3 6 9 6 9-6"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-6.5A8 8 0 1 1 21 12z"/>',
  files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-4 3 2 4-4 4 4"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  down: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16"/>',
  paper: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  zip: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M10 7h2M10 10h2M10 13h2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/>',
  clip: '<path d="M21 11.5 12 20a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/>',
  reply: '<path d="M9 17 4 12l5-5M4 12h10a6 6 0 0 1 6 6v1"/>',
  forward: '<path d="m15 17 5-5-5-5M20 12H10a6 6 0 0 0-6 6v1"/>',
  tasks: '<path d="M4 6h2l1 1 2-2M4 12h2l1 1 2-2M4 18h2l1 1 2-2M13 6h7M13 12h7M13 18h7"/>',
  note: '<path d="M4 4h16v12l-4 4H4z"/><path d="M20 16h-4v4"/><path d="M8 9h8M8 13h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
};
const svg = (p, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

// Einträge mit `cap` erscheinen nur, wenn App.caps[cap] === true ist
// (d. h. wenn sich für die Funktion auch wirklich Daten laden lassen).
const NAV = [
  { id: "home", label: "Übersicht", icon: I.home },
  { id: "mail", label: "E-Mails", icon: I.mail },
  { id: "messages", label: "Nachrichten", icon: I.chat, cap: "messages" },
  { id: "files", label: "Dateien", icon: I.files },
  { id: "calendar", label: "Kalender", icon: I.calendar },
  { id: "tasks", label: "Aufgaben", icon: I.tasks, cap: "tasks" },
  { id: "notes", label: "Notizen", icon: I.note, cap: "notes" },
  { id: "photos", label: "Fotoalben", icon: I.photo, cap: "photos" },
];
/** Nav-Eintrag verfügbar? (ungated oder Capability aktiv) */
function navAvailable(n) { return !n.cap || !!(App.caps && App.caps[n.cap]); }

/** Einfacher modaler Dialog mit Titel, Text (Zeilenumbrüche erlaubt) und OK-Button. */
function showDialog(title, message, okLabel = "Verstanden") {
  const box = el("div", { class: "modal-box" });
  box.append(el("h3", { class: "modal-title" }, title));
  for (const para of String(message).split("\n\n")) box.append(el("p", { class: "modal-text" }, para));
  const scrim = el("div", { class: "modal-scrim" });
  function close() { scrim.remove(); document.removeEventListener("keydown", onKey); }
  function onKey(e) { if (e.key === "Escape") close(); }
  box.append(el("div", { class: "modal-actions" }, el("button", { class: "btn primary", onclick: close }, okLabel)));
  scrim.append(box);
  scrim.addEventListener("click", e => { if (e.target === scrim) close(); });
  document.addEventListener("keydown", onKey);
  document.body.append(scrim);
  return close;
}

function emptyBox(icon, text) {
  return el("div", { class: "empty" }, el("div", { html: svg(icon) }), el("div", {}, text));
}
