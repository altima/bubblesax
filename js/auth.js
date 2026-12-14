"use strict";
/* ================================================================
 *  auth.js – Login, Konto-Aktivierung, Login-Bildschirm, Theme
 * ================================================================ */
let photosNoticeShown = false;   // Fotoalben-Hinweis nur einmal pro Sitzung zeigen

function sessionFor(acc) {
  let s = sessions.get(acc.email.toLowerCase());
  if (!s) {
    s = new Session({ email: acc.email, password: acc.password, trustToken: acc.trustToken, sid: acc.sid, lastActivity: acc.lastActivity });
    sessions.set(acc.email.toLowerCase(), s);
  }
  // Mitgliedschaften/Nutzer aus dem Speicher vorbelegen, damit sie auch bei einer
  // fortgesetzten Sitzung (ohne frisches login) sofort verfügbar sind.
  if ((!s.groups || !s.groups.length) && Array.isArray(acc.groups)) s.groups = acc.groups;
  if (!s.user && acc.user) s.user = acc.user;
  return s;
}
function persistSession(acc, s) {
  const rec = Store.get(acc.email) || acc;
  rec.sid = s.sid; rec.lastActivity = s.lastActivity;
  rec.trustToken = s.creds.trustToken || rec.trustToken;
  if (s.groups && s.groups.length) rec.groups = s.groups;
  if (s.user) { rec.user = s.user; rec.name = s.user.fullname || s.user.name_hr || rec.name; }
  Store.upsert(rec);
}

async function doLogin(creds, remember) {
  const s = new Session(creds);
  await s.login(); // wirft bei Fehler
  const acc = {
    email: creds.email,
    password: creds.password,              // bei !remember nur in sessionStorage
    trustToken: s.creds.trustToken,
    name: s.user ? (s.user.fullname || s.user.name_hr) : creds.email,
    groups: s.groups, user: s.user,
    remember, sid: s.sid, lastActivity: s.lastActivity
  };
  sessions.set(creds.email.toLowerCase(), s);
  Store.upsert(acc); Store.setActive(creds.email);
  return acc;
}

async function activate(acc, fresh = false) {
  activeAcc = acc; S = sessionFor(acc); Store.setActive(acc.email);
  App.cache = {};
  $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
  buildChrome();
  try {
    await S.ensure();
    // Fortgesetzte bzw. gewechselte Sitzungen einmal frisch anmelden (sofern
    // Zugangsdaten vorhanden). Ein bloßes reload liefert weder die Mitglieder-
    // liste noch den vollen Server-Kontext – erst nach einem echten login sind
    // Gruppen UND Objekte wie Kalender, Aufgaben, Notizen, Messenger zuverlässig
    // nutzbar. Bei einem gerade erfolgten Login (fresh) ist das nicht nötig.
    if (!fresh && (acc.password || acc.trustToken)) {
      try { await S.login(); } catch (_) {}
    }
    persistSession(acc, S);
  }
  catch (e) {
    if (!acc.password && !acc.trustToken) { toast("Sitzung abgelaufen – bitte neu anmelden", "err"); return backToLogin(acc.email); }
    toast("Anmeldung fehlgeschlagen: " + e.message, "err"); return backToLogin(acc.email);
  }
  // Nutzbare Funktionen erkennen → nur verfügbare Menüpunkte anzeigen.
  try { App.caps = await detectCaps(); } catch (_) { App.caps = {}; }
  renderNav(); go("home");
  // Einmaliger Hinweis, wenn die Fotoalben-Funktion nicht (voll) verfügbar ist.
  if (!App.caps.photos && !photosNoticeShown) {
    photosNoticeShown = true;
    showDialog("Fotoalben nur eingeschränkt verfügbar",
      "Die echten LernSax-Fotoalben lassen sich nur mit dem mitgelieferten Server (wws-Proxy) laden. " +
      "Dieser ist hier nicht erreichbar – z. B. bei rein statischem Hosting wie GitHub Pages.\n\n" +
      "Die Fotoalben-Ansicht ist deshalb ausgeblendet. Betreibst du BubbleSax mit dem beiliegenden " +
      "Server (node server.js / Docker), erscheint sie automatisch.");
  }
}

function backToLogin(prefill) {
  $("#app").classList.add("hidden"); $("#login").classList.remove("hidden");
  renderAcctList();
  if (prefill) { $("#liEmail").value = prefill; $("#liPass").value = ""; $("#liPass").focus(); }
}

/* ---------- Login-Bildschirm ---------- */
function renderAcctList() {
  const list = Store.load(); const box = $("#acctList"); box.innerHTML = "";
  const show = list.length > 0;
  $("#acctList").classList.toggle("hidden", !show);
  $("#acctDivider").classList.toggle("hidden", !show);
  for (const a of list) {
    box.append(el("button", { class: "acct-row", type: "button", onclick: () => loginStored(a) },
      el("span", { class: "avatar", style: `background:${avColor(a.email)}` }, initials(a.name || a.email)),
      el("span", { class: "meta" }, el("b", {}, a.name || a.email), el("span", {}, a.email)),
      el("span", {
        class: "del", title: "Konto entfernen",
        onclick: ev => { ev.stopPropagation(); Store.remove(a.email); renderAcctList(); }
      }, el("span", { html: svg(I.trash) }))));
  }
}
async function loginStored(a) {
  if (a.password || a.trustToken) { try { await activate(a); return; } catch (_) {} }
  $("#liEmail").value = a.email; $("#liPass").value = ""; $("#liPass").focus();
  $("#liRemember").checked = !!a.remember;
}

function initLoginForm() {
  $("#loginForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const email = $("#liEmail").value.trim(), password = $("#liPass").value, totp = $("#liTotp").value.trim();
    const remember = $("#liRemember").checked;
    const btn = $("#liBtn"), errBox = $("#loginErr"); errBox.innerHTML = "";
    btn.disabled = true; const old = btn.textContent; btn.innerHTML = '<span class="spin" style="border-top-color:#fff"></span>';
    try {
      const acc = await doLogin({ email, password, totp: totp || undefined }, remember);
      $("#liPass").value = ""; $("#liTotp").value = ""; $("#totpField").classList.add("hidden");
      await activate(acc, true);   // frisch angemeldet → kein zweiter login nötig
    } catch (e) {
      if (e.totpRequired) { $("#totpField").classList.remove("hidden"); $("#liTotp").focus(); toast("Bitte 2FA-Code eingeben"); }
      else errBox.append(el("div", { class: "err-box" }, e.message || "Anmeldung fehlgeschlagen"));
    } finally { btn.disabled = false; btn.textContent = old; }
  });
}

/* ---------- Theme ---------- */
function applyTheme(t) { if (t) document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme"); }
function toggleTheme() {
  const cur = document.documentElement.getAttribute("data-theme");
  const dark = cur ? cur === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
  const next = dark ? "light" : "dark"; applyTheme(next); localStorage.setItem("lernsax_theme", next);
}

/* ---------- Abmelden ---------- */
async function logoutActive() {
  try { await S.logout(); } catch (_) {}
  sessions.delete(activeAcc.email.toLowerCase());
  Store.remove(activeAcc.email);
  const rest = Store.load();
  if (rest.length) { try { await activate(rest[0]); return; } catch (_) {} }
  activeAcc = null; S = null; backToLogin();
}
