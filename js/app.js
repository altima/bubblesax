"use strict";
/* ================================================================
 *  app.js – Router, App-Rahmen (Navigation/Header), Start
 *  Muss als LETZTES Script geladen werden.
 * ================================================================ */

/* ---------- Router ---------- */
async function go(view, force = false) {
  App.view = view; setActiveNav();
  $("#viewTitle").textContent = NAV.find(n => n.id === view)?.label || "";
  $("#btnChatBack").classList.add("hidden");
  const c = $("#content"); c.scrollTop = 0;
  c.innerHTML = `<div class="center-load"><span class="spin"></span> Lädt…</div>`;
  try { await views[view](c, force); }
  catch (e) { console.error(e); c.innerHTML = ""; c.append(el("div", { class: "view" }, el("div", { class: "err-box" }, "Fehler: " + (e.message || e)))); }
  if (activeAcc && S) persistSession(activeAcc, S);
}

/* ---------- Chrome: Kopfzeile / Konto ---------- */
function buildChrome() {
  const av = $("#acctCurAv"); av.textContent = initials(activeAcc.name || activeAcc.email); av.style.background = avColor(activeAcc.email);
  $("#acctCurName").textContent = activeAcc.name || activeAcc.email;
  $("#acctCurMail").textContent = activeAcc.email;
}
/* ---------- Capability-Erkennung ----------
 * Manche LernSax-Funktionen sind nicht für jedes Konto/jede Instanz nutzbar.
 * Wir prüfen vor dem Aufbau der Navigation, wofür sich wirklich Daten laden
 * lassen; nur dann erscheint der Menüpunkt (NAV-Eintrag mit `cap`). */
async function probePhotosProxy() {
  try {
    const res = await fetch("api/version", { method: "GET" });
    if (!res.ok) return false;
    const d = await res.json();
    return !!(d && d.app === "BubbleSax" && (d.images || d.images_debug));
  } catch (_) { return false; }
}
async function detectCaps() {
  const caps = { messages: false, tasks: false, notes: false, photos: false };
  await Promise.allSettled([
    probePhotosProxy().then(v => { caps.photos = v; }),
    api.msg.history(S).then(() => { caps.messages = true; }, () => {}),
    api.tasks.list(S).then(() => { caps.tasks = true; }, () => {}),
    api.notes.list(S).then(() => { caps.notes = true; }, () => {}),
  ]);
  return caps;
}

function renderNav() {
  const ni = $("#navItems"); ni.innerHTML = "";
  const bn = $("#bottomNav"); bn.innerHTML = "";
  for (const n of NAV) {
    if (!navAvailable(n)) continue;
    ni.append(el("button", { class: "nav-item" + (App.view === n.id ? " active" : ""), "data-nav": n.id, onclick: () => { go(n.id); closeSidebar(); } },
      el("span", { html: svg(n.icon) }), el("span", {}, n.label),
      n.id === "mail" ? el("span", { class: "badge hidden", "data-badge": "mail" }) : null));
    bn.append(el("button", { class: (App.view === n.id ? "active" : ""), "data-nav": n.id, onclick: () => go(n.id) },
      el("span", { html: svg(n.icon) }), el("span", {}, n.label),
      n.id === "mail" ? el("span", { class: "badge hidden", "data-badge": "mail-bn" }) : null));
  }
}
function setActiveNav() { document.querySelectorAll("[data-nav]").forEach(b => b.classList.toggle("active", b.dataset.nav === App.view)); }
function setBadge(n) {
  const show = n > 0;
  document.querySelectorAll('[data-badge="mail"],[data-badge="mail-bn"]').forEach(b => { b.classList.toggle("hidden", !show); b.textContent = n > 99 ? "99+" : String(n); });
}

/* ---------- Sidebar (mobil) ---------- */
function openSidebar() { $("#sidebar").classList.add("open"); $("#navScrim").classList.add("open"); }
function closeSidebar() { $("#sidebar").classList.remove("open"); $("#navScrim").classList.remove("open"); }

/* ---------- Konto-Menü ---------- */
function openAcctMenu() {
  const m = $("#acctMenu"); m.innerHTML = "";
  for (const a of Store.load()) {
    if (a.email.toLowerCase() === activeAcc.email.toLowerCase()) continue;
    m.append(el("button", { onclick: async () => { m.classList.add("hidden"); try { await activate(a); } catch (e) { toast(e.message, "err"); } } },
      el("span", { class: "avatar", style: `width:24px;height:24px;font-size:11px;background:${avColor(a.email)}` }, initials(a.name || a.email)),
      el("span", {}, a.name || a.email)));
  }
  m.append(el("button", { onclick: () => { m.classList.add("hidden"); $("#app").classList.add("hidden"); $("#login").classList.remove("hidden"); renderAcctList(); $("#liEmail").value = ""; $("#liPass").value = ""; $("#liEmail").focus(); } },
    el("span", { class: "mi-ico", html: svg(I.plus) }), "Konto hinzufügen"));
  m.append(el("button", { onclick: () => logoutActive() }, el("span", { class: "mi-ico", html: svg(I.logout) }), "Abmelden"));
  m.classList.remove("hidden");
}

/* ---------- Event-Verdrahtung ---------- */
function wireChrome() {
  $("#btnMenu").onclick = openSidebar;
  $("#navScrim").onclick = closeSidebar;
  $("#btnRefresh").onclick = () => go(App.view, true);
  $("#btnTheme").onclick = toggleTheme;
  $("#btnChatBack").onclick = () => { document.querySelector(".chat-wrap")?.classList.remove("showchat"); $("#btnChatBack").classList.add("hidden"); };
  $("#acctCur").onclick = () => { const m = $("#acctMenu"); m.classList.contains("hidden") ? openAcctMenu() : m.classList.add("hidden"); };
  document.addEventListener("click", e => { if (!e.target.closest(".acct-switch")) $("#acctMenu").classList.add("hidden"); });
}

/* ---------- Start ---------- */
(async function boot() {
  applyTheme(localStorage.getItem("lernsax_theme"));
  initLoginForm();
  wireChrome();
  renderAcctList();

  const acc = Store.get(Store.activeEmail());
  if (acc && (acc.password || acc.trustToken)) {
    try { await activate(acc); return; } catch (_) {}
  }
  const list = Store.load();
  if (list[0]) $("#liEmail").value = list[0].email;
  $("#login").classList.remove("hidden");
})();
