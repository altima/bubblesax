"use strict";
/* ================================================================
 *  views.js – alle Ansichten (Übersicht, Mail, Nachrichten,
 *             Dateien, Fotoalben) + Lightbox + ZIP-Download
 * ================================================================ */
function saveBlob(blob, name) {
  const u = URL.createObjectURL(blob);
  const a = el("a", { href: u, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}

/* ================================================================
 *  Übersicht / Dashboard
 * ================================================================ */
views.home = async (c) => {
  const view = el("div", { class: "view" });
  const hour = new Date().getHours();
  const greet = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const name = (activeAcc.name || "").split(" ")[0] || "";
  view.append(el("h1", { class: "hello" }, `${greet}${name ? ", " + name : ""}!`),
    el("p", { class: "hello-sub" }, activeAcc.email));

  view.append(el("div", { class: "disclaimer" },
    el("span", { class: "di", html: svg(I.info) }),
    el("span", {}, el("b", {}, "Inoffizielle private Eigenentwicklung. "),
      "BubbleSax steht in keiner Verbindung zu LernSax, WebWeaver oder DigiOnline, nutzt eine ",
      "inoffiziell dokumentierte API und kann Fehler enthalten. Nutzung auf eigene Gefahr.")));

  const tiles = el("div", { class: "tiles" }); view.append(tiles);
  const groups = S.groups || [];
  if (groups.length) {
    view.append(el("div", { class: "section-h" }, "Meine Klassen & Gruppen"));
    const gg = el("div", { class: "group-grid" });
    for (const g of groups) {
      gg.append(el("button", { class: "group-card", onclick: () => { App._filesGroup = g.login; go("files"); } },
        el("span", { class: "gi", style: `background:${avColor(g.login)}` }, initials(g.name_hr || g.login)),
        el("span", { class: "gm" }, el("b", {}, g.name_hr || g.login), el("span", {}, g.login))));
    }
    view.append(gg);
  }
  c.innerHTML = ""; c.append(view);

  const mkTile = (icon, val, label, onclick) => el("button", { class: "tile", onclick },
    el("span", { class: "ti", html: svg(icon) }), el("span", {}, el("div", { class: "tv" }, String(val)), el("div", { class: "tl" }, label)));
  try {
    const folders = await api.mail.folders(S);
    const unread = folders.reduce((n, f) => n + (+f.unread || 0), 0);
    setBadge(unread);
    tiles.append(mkTile(I.mail, unread, unread === 1 ? "ungelesene E-Mail" : "ungelesene E-Mails", () => go("mail")));
  } catch (_) { tiles.append(mkTile(I.mail, "–", "E-Mails", () => go("mail"))); }
  tiles.append(mkTile(I.files, groups.length + 1, "Dateibereiche", () => go("files")));
  if (App.caps.messages) tiles.append(mkTile(I.chat, "→", "Nachrichten", () => go("messages")));
  if (App.caps.tasks) tiles.append(mkTile(I.tasks, "→", "Aufgaben öffnen", () => go("tasks")));
  if (App.caps.notes) tiles.append(mkTile(I.note, "→", "Notizen öffnen", () => go("notes")));
  if (App.caps.photos) tiles.append(mkTile(I.photo, "→", "Fotoalben öffnen", () => go("photos")));
};

/* ================================================================
 *  E-Mails
 * ================================================================ */
views.mail = async (c, force) => {
  if (!App.cache.folders || force) App.cache.folders = await api.mail.folders(S);
  const folders = App.cache.folders;
  const inbox = folders.find(f => f.is_inbox) || folders[0];
  if (!App.mailFolder || force || !folders.find(f => f.id === App.mailFolder)) App.mailFolder = inbox?.id;
  setBadge(folders.reduce((n, f) => n + (+f.unread || 0), 0));

  const view = el("div", { class: "view" });
  const chips = el("div", { class: "chip-row" });
  for (const f of folders) {
    chips.append(el("button", { class: "chip" + (f.id === App.mailFolder ? " active" : ""), onclick: () => { App.mailFolder = f.id; go("mail"); } },
      f.name, (+f.unread ? el("span", { class: "cb" }, String(f.unread)) : null)));
  }
  view.append(chips);
  view.append(el("div", { class: "list-toolbar" },
    el("button", { class: "btn primary", onclick: () => openCompose({ title: "Neue E-Mail" }) }, el("span", { html: svg(I.plus) }), "Neue E-Mail")));
  const listBox = el("div", { class: "list" }); view.append(listBox);
  listBox.innerHTML = `<div class="center-load"><span class="spin"></span> Lädt…</div>`;
  c.innerHTML = ""; c.append(view);

  let msgs = [];
  try { msgs = await api.mail.messages(S, App.mailFolder, { limit: 60 }); }
  catch (e) { listBox.innerHTML = ""; listBox.append(el("div", { class: "err-box" }, e.message)); return; }
  msgs.sort((a, b) => (b.date || 0) - (a.date || 0));
  listBox.innerHTML = "";
  if (!msgs.length) { listBox.append(emptyBox(I.mail, "Keine E-Mails in diesem Ordner")); return; }
  const folder = folders.find(f => f.id === App.mailFolder);
  const outgoing = folder && (folder.is_sent || folder.is_drafts);
  for (const m of msgs) {
    const party = outgoing ? (m.to && m.to[0]) : (m.from && m.from[0]);
    const who = party ? (party.name || party.addr) : "Unbekannt";
    listBox.append(el("button", { class: "li " + (m.is_unread ? "unread" : ""), onclick: () => openMail(App.mailFolder, m.id) },
      el("span", { class: "avatar", style: `width:40px;height:40px;background:${avColor(party?.addr || who)}` }, initials(who)),
      el("span", { class: "bd" },
        el("span", { class: "r1" }, el("b", {}, who), el("time", {}, fmtDate(m.date))),
        el("span", { class: "r2" }, (m.subject || "(kein Betreff)") + (m.preview ? " – " + clampText(m.preview, 100) : ""))),
      m.has_attachments ? el("span", { class: "ic", html: svg(I.clip) }) : null,
      m.is_unread ? el("span", { class: "dot" }) : null));
  }
};

async function openMail(folder_id, message_id) {
  const c = $("#content"); c.scrollTop = 0;
  c.innerHTML = `<div class="center-load"><span class="spin"></span> E-Mail wird geladen…</div>`;
  let m;
  try { m = await api.mail.read(S, folder_id, message_id); }
  catch (e) { c.innerHTML = ""; c.append(el("div", { class: "view" }, el("div", { class: "err-box" }, e.message))); return; }

  const view = el("div", { class: "view" });
  const from = (m.from && m.from[0]) || {};
  const party = p => p.name && p.name !== p.addr ? `${p.name} <${p.addr}>` : (p.name || p.addr || "");
  const toArr = m.to || [], ccArr = m.cc || [], bccArr = m.bcc || [];
  const total = toArr.length + ccArr.length + bccArr.length;

  function replyTo(all) {
    const me = (activeAcc.email || "").toLowerCase();
    const toAddr = from.addr || "";
    let cc = "";
    if (all) {
      const others = [...toArr, ...ccArr].map(p => p.addr).filter(a => a && a.toLowerCase() !== me && a.toLowerCase() !== toAddr.toLowerCase());
      cc = [...new Set(others)].join(", ");
    }
    const subj = /^re:/i.test(m.subject || "") ? m.subject : "Re: " + (m.subject || "");
    openCompose({ to: toAddr, cc, subject: subj, body: mailQuote(m), title: "Antworten", focusBody: true, refFolder: folder_id, refMsg: message_id, refMode: "answered" });
  }
  function forward() {
    const subj = /^fwd:/i.test(m.subject || "") ? m.subject : "Fwd: " + (m.subject || "");
    openCompose({ subject: subj, body: mailQuote(m), title: "Weiterleiten", refFolder: folder_id, refMsg: message_id, refMode: "forwarded" });
  }

  view.append(el("div", { class: "reader-actions" },
    el("button", { class: "btn ghost", onclick: () => go("mail") }, el("span", { html: svg(I.back) }), "Zurück"),
    el("span", { class: "grow" }),
    el("button", { class: "btn ghost", onclick: () => replyTo(false) }, el("span", { html: svg(I.reply) }), "Antworten"),
    (total > 1 ? el("button", { class: "btn ghost", onclick: () => replyTo(true) }, "Allen antworten") : null),
    el("button", { class: "btn ghost", onclick: forward }, el("span", { html: svg(I.forward) }), "Weiterleiten")));

  const recip = el("div", { style: "font-size:12px" });
  let expanded = false;
  function renderRecip() {
    recip.innerHTML = "";
    if (!total) { recip.append(el("span", {}, "an: —")); return; }
    const toggle = (label, fn) => el("button", { class: "link-toggle", onclick: fn }, label);
    if (!expanded) {
      const first = toArr[0] || ccArr[0] || bccArr[0];
      recip.append(el("span", {}, "an: " + party(first)));
      if (total > 1) recip.append(toggle(` +${total - 1} weitere`, () => { expanded = true; renderRecip(); }));
    } else {
      if (toArr.length) recip.append(el("div", {}, "an: " + toArr.map(party).join(", ")));
      if (ccArr.length) recip.append(el("div", {}, "Kopie: " + ccArr.map(party).join(", ")));
      if (bccArr.length) recip.append(el("div", {}, "Blindkopie: " + bccArr.map(party).join(", ")));
      recip.append(toggle(" weniger anzeigen", () => { expanded = false; renderRecip(); }));
    }
  }
  renderRecip();

  const reader = el("div", { class: "reader" });
  reader.append(el("div", { class: "reader-head" },
    el("h2", {}, m.subject || "(kein Betreff)"),
    el("div", { class: "reader-meta" },
      el("span", { class: "avatar", style: `background:${avColor(from.addr || from.name || "")}` }, initials(from.name || from.addr)),
      el("span", { class: "who" }, el("b", {}, from.name || from.addr || "Unbekannt"),
        recip,
        el("div", { style: "font-size:12px" }, fmtDateFull(m.date))))));

  const body = el("div", { class: "reader-body" });
  if (m.body_html) {
    const frame = el("iframe", { sandbox: "allow-same-origin" });
    body.append(frame);
    setTimeout(() => {
      try {
        const doc = frame.contentDocument; doc.open();
        doc.write('<base target="_blank"><style>body{font-family:system-ui,sans-serif;color:#1b2733;margin:0;line-height:1.6}img{max-width:100%;height:auto}</style>' + m.body_html);
        doc.close();
        const resize = () => frame.style.height = Math.min(doc.body.scrollHeight + 20, 4000) + "px";
        resize(); setTimeout(resize, 300);
      } catch (_) { body.textContent = m.body_plain || ""; }
    }, 0);
  } else {
    body.append(el("div", { style: "white-space:pre-wrap" }, m.body_plain || "(kein Inhalt)"));
  }
  reader.append(body);

  const atts = m.files || m.attachments || [];
  if (atts.length) {
    const ab = el("div", { style: "padding:0 20px 20px" });
    ab.append(el("div", { class: "section-h", style: "margin:4px 0 8px" }, atts.length + (atts.length > 1 ? " Anhänge" : " Anhang")));
    for (const a of atts) {
      ab.append(el("div", { class: "att" },
        el("span", { html: svg(I.file) }),
        el("span", { class: "an" }, a.name || a.id),
        el("span", { class: "size" }, a.size ? fmtSize(a.size) : ""),
        el("button", { class: "btn ghost icon", title: "Herunterladen", onclick: ev => downloadAttachment(ev, folder_id, message_id, a) }, el("span", { html: svg(I.down) }))));
    }
    reader.append(ab);
  }
  view.append(reader);
  c.innerHTML = ""; c.append(view);
  api.mail.folders(S).then(f => { App.cache.folders = f; setBadge(f.reduce((n, x) => n + (+x.unread || 0), 0)); }).catch(() => {});
}

async function downloadAttachment(ev, folder_id, message_id, a) {
  const btn = ev.currentTarget; const old = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; btn.disabled = true;
  try {
    const info = await api.mail.attachUrl(S, { folder_id, message_id, file_id: a.id });
    const url = (info.download_url || info.url || "").replace(/%(?![0-9A-Fa-f]{2})/g, "%25");
    if (!url) throw new Error("Kein Download-Link");
    const res = await fetch(url); saveBlob(await res.blob(), a.name || "anhang");
  } catch (e) { toast("Download fehlgeschlagen: " + e.message, "err"); }
  finally { btn.innerHTML = svg(I.down); btn.disabled = false; }
}

/* ================================================================
 *  E-Mail verfassen / antworten / weiterleiten
 * ================================================================ */
function htmlToText(html) { const d = el("div"); d.innerHTML = html || ""; return (d.textContent || "").replace(/\n{3,}/g, "\n\n").trim(); }
function mailQuote(m) {
  const who = (m.from && m.from[0]) ? (m.from[0].name || m.from[0].addr || "Unbekannt") : "Unbekannt";
  const txt = m.body_plain || htmlToText(m.body_html);
  const quoted = "> " + String(txt || "").replace(/\r?\n/g, "\n> ");
  return `\n\nAm ${fmtDateFull(m.date)} schrieb ${who}:\n${quoted}\n`;
}
function openCompose(draft) { App.composeDraft = draft || {}; go("compose"); }

async function fileToBase64(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ""; const CH = 0x8000;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
  return btoa(bin);
}

views.compose = async (c) => {
  const d = App.composeDraft || {};
  const view = el("div", { class: "view" });
  $("#viewTitle").textContent = d.title || "Neue E-Mail";
  view.append(el("button", { class: "btn ghost", style: "margin-bottom:14px", onclick: () => go("mail") }, el("span", { html: svg(I.back) }), "Abbrechen"));

  const toIn = el("input", { type: "text", class: "ci", value: d.to || "", placeholder: "mehrere mit Komma trennen" });
  const ccIn = el("input", { type: "text", class: "ci", value: d.cc || "" });
  const bccIn = el("input", { type: "text", class: "ci", value: d.bcc || "" });
  const subjIn = el("input", { type: "text", class: "ci", value: d.subject || "" });
  const bodyIn = el("textarea", { class: "ci", rows: "14" }); bodyIn.value = d.body || "";

  const ccWrap = el("div", { class: "field" + (d.cc ? "" : " hidden") }, el("label", {}, "Kopie (CC)"), ccIn);
  const bccWrap = el("div", { class: "field" + (d.bcc ? "" : " hidden") }, el("label", {}, "Blindkopie (BCC)"), bccIn);

  // Anhänge
  const attachments = []; // { file, name }
  const attList = el("div", { class: "attach-list" });
  const fileInput = el("input", { type: "file", multiple: "", style: "display:none", onchange: ev => { for (const f of ev.target.files) attachments.push({ file: f, name: f.name }); ev.target.value = ""; renderAtt(); } });
  function renderAtt() {
    attList.innerHTML = "";
    attachments.forEach((a, i) => attList.append(el("div", { class: "att" },
      el("span", { html: svg(I.clip) }),
      el("span", { class: "an" }, a.name),
      el("span", { class: "size" }, a.file.size ? fmtSize(a.file.size) : ""),
      el("button", { class: "btn ghost icon", title: "Entfernen", onclick: () => { attachments.splice(i, 1); renderAtt(); } }, el("span", { html: svg(I.x) })))));
  }

  const form = el("div", { class: "compose" },
    el("div", { class: "field" }, el("label", {}, "An"), toIn),
    el("div", { class: "compose-toggles" },
      el("button", { class: "link-toggle", onclick: () => ccWrap.classList.toggle("hidden") }, "+ CC"),
      el("button", { class: "link-toggle", onclick: () => bccWrap.classList.toggle("hidden") }, "+ BCC")),
    ccWrap, bccWrap,
    el("div", { class: "field" }, el("label", {}, "Betreff"), subjIn),
    el("div", { class: "field" }, el("label", {}, "Nachricht"), bodyIn),
    el("div", { class: "field" }, el("label", {}, "Anhänge"),
      el("button", { class: "btn ghost", onclick: () => fileInput.click() }, el("span", { html: svg(I.clip) }), "Datei anhängen"), fileInput, attList));

  const sendBtn = el("button", { class: "btn primary", onclick: send }, el("span", { html: svg(I.paper) }), "Senden");
  form.append(el("div", { class: "compose-actions" }, sendBtn,
    el("button", { class: "btn ghost", onclick: () => go("mail") }, "Abbrechen")));
  view.append(form);
  c.innerHTML = ""; c.append(view);
  (d.focusBody ? bodyIn : toIn).focus();

  async function send() {
    const to = toIn.value.trim();
    if (!to) { toast("Bitte Empfänger angeben", "err"); toIn.focus(); return; }
    sendBtn.disabled = true; const old = sendBtn.innerHTML;
    try {
      const p = { to, subject: subjIn.value.trim(), body_plain: bodyIn.value };
      const cc = ccIn.value.trim(), bcc = bccIn.value.trim();
      if (cc) p.cc = cc;
      if (bcc) p.bcc = bcc;
      if (d.refMsg) { p.reference_folder_id = d.refFolder; p.reference_message_id = d.refMsg; p.reference_mode = d.refMode; }
      if (attachments.length) {
        const ids = [];
        for (let i = 0; i < attachments.length; i++) {
          sendBtn.innerHTML = `<span class="spin" style="border-top-color:#fff"></span> Anhang ${i + 1}/${attachments.length}…`;
          ids.push(await api.session.addFile(S, attachments[i].name, await fileToBase64(attachments[i].file)));
        }
        p.import_session_files = ids;
      }
      sendBtn.innerHTML = '<span class="spin" style="border-top-color:#fff"></span> Senden…';
      await api.mail.send(S, p);
      toast("E-Mail gesendet", "ok");
      App.composeDraft = null;
      go("mail");
    } catch (e) {
      toast("Senden fehlgeschlagen: " + e.message, "err");
      sendBtn.disabled = false; sendBtn.innerHTML = old;
    }
  }
};

/* ================================================================
 *  Nachrichten (Messenger / Schnellnachrichten)
 * ================================================================ */
function linkify(t) { return esc(t).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'); }

views.messages = async (c) => {
  let history = [];
  try {
    const [hist, unread] = await Promise.all([api.msg.history(S).catch(() => []), api.msg.unread(S).catch(() => [])]);
    history = [...hist];
    const seen = new Set(history.map(m => m.id));
    for (const u of unread) if (!seen.has(u.id)) history.push(u);
  } catch (e) { c.innerHTML = ""; c.append(el("div", { class: "view" }, el("div", { class: "err-box" }, e.message))); return; }

  const me = (activeAcc.email || "").toLowerCase();
  const chats = new Map();
  const partyOf = p => typeof p === "string" ? { login: p } : (p || {});
  for (const m of history) {
    const from = partyOf(m.from), to = partyOf(m.to);
    const fromLogin = (m.from_login || from.login || "").toLowerCase();
    const mine = fromLogin === me || m.flags === "s" || m.direction === "out";
    const partner = mine ? (to.login || m.to_login) : (from.login || m.from_login);
    const partnerName = mine ? (to.name_hr || to.name || partner) : (from.name_hr || from.name || partner);
    if (!partner) continue;
    const key = partner.toLowerCase();
    if (!chats.has(key)) chats.set(key, { login: partner, name: partnerName, msgs: [] });
    const chat = chats.get(key);
    if (partnerName && (!chat.name || chat.name === chat.login)) chat.name = partnerName;
    chat.msgs.push({ id: m.id, text: m.text, date: +m.date || 0, mine });
  }
  const chatList = [...chats.values()];
  for (const ch of chatList) { ch.msgs.sort((a, b) => a.date - b.date); ch.last = ch.msgs[ch.msgs.length - 1]; }
  chatList.sort((a, b) => (b.last?.date || 0) - (a.last?.date || 0));

  const view = el("div", { class: "view" });
  const wrap = el("div", { class: "chat-wrap" });
  const listPane = el("div", { class: "chat-list" });
  const mainPane = el("div", { class: "chat-main" });
  wrap.append(listPane, mainPane); view.append(wrap); c.innerHTML = ""; c.append(view);

  if (!chatList.length) { listPane.append(emptyBox(I.chat, "Noch keine Nachrichten")); }
  function renderList() {
    listPane.innerHTML = "";
    for (const ch of chatList) {
      listPane.append(el("button", { class: "li" + (App.chatOpen === ch.login ? " unread" : ""), onclick: () => openChat(ch) },
        el("span", { class: "avatar", style: `width:40px;height:40px;background:${avColor(ch.login)}` }, initials(ch.name)),
        el("span", { class: "bd" },
          el("span", { class: "r1" }, el("b", {}, ch.name), el("time", {}, fmtDate(ch.last?.date))),
          el("span", { class: "r2" }, (ch.last?.mine ? "Du: " : "") + (ch.last?.text || "")))));
    }
  }
  renderList();

  function openChat(ch) {
    App.chatOpen = ch.login;
    mainPane.innerHTML = "";
    mainPane.append(el("div", { class: "chat-head" },
      el("span", { class: "avatar", style: `width:36px;height:36px;background:${avColor(ch.login)}` }, initials(ch.name)),
      el("span", {}, el("b", {}, ch.name), el("div", { style: "font-size:12px;color:var(--muted)" }, ch.login))));
    const scroll = el("div", { class: "chat-scroll" });
    let lastDay = "";
    for (const m of ch.msgs) {
      const day = new Date(m.date > 1e11 ? m.date : m.date * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" });
      if (day !== lastDay) { scroll.append(el("div", { class: "day-sep" }, day)); lastDay = day; }
      scroll.append(el("div", { class: "bubble " + (m.mine ? "out" : "in") }, el("span", { html: linkify(m.text) }), el("time", {}, fmtDate(m.date))));
    }
    mainPane.append(scroll);
    const ta = el("textarea", { rows: "1", placeholder: "Nachricht…", oninput: e => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px"; } });
    const send = async () => {
      const text = ta.value.trim(); if (!text) return;
      ta.value = ""; ta.style.height = "auto";
      try {
        await api.msg.send(S, ch.login, text);
        ch.msgs.push({ id: Date.now(), text, date: Math.floor(Date.now() / 1000), mine: true }); ch.last = ch.msgs[ch.msgs.length - 1];
        openChat(ch); renderList();
      } catch (e) { toast("Senden fehlgeschlagen: " + e.message, "err"); ta.value = text; }
    };
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
    mainPane.append(el("div", { class: "chat-compose" }, ta, el("button", { class: "btn primary icon", onclick: send }, el("span", { html: svg(I.paper) }))));
    scroll.scrollTop = scroll.scrollHeight;
    renderList();
    if (matchMedia("(max-width:860px)").matches) { wrap.classList.add("showchat"); $("#btnChatBack").classList.remove("hidden"); }
  }
  if (chatList.length && matchMedia("(min-width:861px)").matches) openChat(chatList[0]);
  else if (chatList.length) mainPane.append(emptyBox(I.chat, "Wähle links eine Unterhaltung"));
};

/* ================================================================
 *  Dateien gemeinsam genutzte Helfer
 * ================================================================ */
function scopeOptions() {
  const opts = [{ key: "__personal__", label: "Eigene Dateien", group: undefined }];
  for (const g of (S.groups || [])) opts.push({ key: g.login, label: g.name_hr || g.login, group: g.login });
  return opts;
}
async function loadEntries(groupKey, force) {
  App.cache.files = App.cache.files || {};
  if (App.cache.files[groupKey] && !force) return App.cache.files[groupKey];
  const group = groupKey === "__personal__" ? undefined : groupKey;
  const entries = await api.files.list(S, group);
  App.cache.files[groupKey] = entries; return entries;
}
function rootsOf(entries) {
  const ids = new Set(entries.map(e => e.id));
  return entries.filter(e => !e.parent_id || e.parent_id === e.id || !ids.has(e.parent_id));
}
function sortEntries(a, b) { if (a.type !== b.type) return a.type === "folder" ? -1 : 1; return (a.name || "").localeCompare(b.name || "", "de", { sensitivity: "base" }); }
function isImage(name) { return /\.(jpe?g|png|gif|webp|bmp|svg|heic|avif)$/i.test(name || ""); }
function isPdf(name) { return /\.pdf$/i.test(name || ""); }

/** Vollständigen Datei-Inhalt als Blob holen (get_file base64 → sonst Download-URL). */
async function fetchFileBlob(group, e) {
  try {
    const f = await api.files.get(S, group, e.id);
    if (f && f.data) {
      const isB64 = f.data_encoding === "base64" || (/^[A-Za-z0-9+/=\s]+$/.test(f.data) && f.data.length > 100);
      const bin = isB64 ? Uint8Array.from(atob(f.data.replace(/\s/g, "")), ch => ch.charCodeAt(0)) : new TextEncoder().encode(f.data);
      return new Blob([bin]);
    }
  } catch (_) {}
  const url = await api.files.downloadUrl(S, group, e.id);
  if (!url) throw new Error("Kein Download möglich");
  const res = await fetch(url.replace(/%(?![0-9A-Fa-f]{2})/g, "%25"));
  return await res.blob();
}

async function downloadFile(ev, e) {
  const group = App.fileScope === "__personal__" ? undefined : App.fileScope;
  const btn = ev.currentTarget; const old = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; btn.disabled = true;
  try { saveBlob(await fetchFileBlob(group, e), e.name); }
  catch (err) { toast("Download fehlgeschlagen: " + err.message, "err"); }
  finally { btn.innerHTML = old; btn.disabled = false; }
}

/* ================================================================
 *  Dateien (Dokumente) – über WebDAV (zeigt die Ordner zuverlässig)
 * ================================================================ */
function areaStorageUrl(scopeKey) {
  const login = scopeKey === "__personal__" ? activeAcc.email : scopeKey;
  return "https://www.lernsax.de/webdav.php/" + encodeURIComponent(login) + "/storage/";
}

views.files = async (c, force) => {
  const scopes = scopeOptions();
  if (App._filesGroup) { App.fileScope = App._filesGroup; App._filesGroup = null; App.fileStack = null; }
  if (!App.fileScope || !scopes.find(s => s.key === App.fileScope)) App.fileScope = scopes[0].key;

  const view = el("div", { class: "view" });
  const chips = el("div", { class: "chip-row" });
  for (const s of scopes) chips.append(el("button", { class: "chip" + (s.key === App.fileScope ? " active" : ""), onclick: () => { App.fileScope = s.key; App.fileStack = null; go("files"); } }, s.label));
  view.append(chips);

  if (!webdav.available()) {
    view.append(emptyBox(I.files, 'Dateien benötigen dein Passwort (WebDAV).\nMelde dich mit „Angemeldet bleiben" an.'));
    c.innerHTML = ""; c.append(view); return;
  }

  const crumbs = el("div", { class: "crumbs" }); view.append(crumbs);
  const listBox = el("div", { class: "list" }); view.append(listBox);
  c.innerHTML = ""; c.append(view);

  const rootLabel = scopes.find(s => s.key === App.fileScope).label;
  if (!App.fileStack || App.fileStack._scope !== App.fileScope) {
    App.fileStack = [{ name: rootLabel, url: areaStorageUrl(App.fileScope) }];
    App.fileStack._scope = App.fileScope;
  }

  async function render() {
    crumbs.innerHTML = "";
    App.fileStack.forEach((seg, i) => {
      if (i) crumbs.append(el("span", { class: "sep" }, "/"));
      if (i === App.fileStack.length - 1) crumbs.append(el("span", { class: "cur" }, seg.name));
      else crumbs.append(el("button", { onclick: () => { App.fileStack = App.fileStack.slice(0, i + 1); App.fileStack._scope = App.fileScope; render(); } }, seg.name));
    });
    const cur = App.fileStack[App.fileStack.length - 1];
    listBox.innerHTML = `<div class="center-load"><span class="spin"></span> Lädt…</div>`;
    let items;
    try { items = await webdav.propfind(cur.url, 1); }
    catch (e) { listBox.innerHTML = ""; listBox.append(el("div", { class: "err-box" }, e.message)); return; }
    items.sort((a, b) => a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, "de", { sensitivity: "base" }));
    listBox.innerHTML = "";
    if (!items.length) { listBox.append(emptyBox(I.folder, "Dieser Ordner ist leer")); return; }
    const imgs = items.filter(x => !x.dir && isImage(x.name)).map(x => ({ name: x.name, url: x.url }));
    for (const it of items) {
      if (it.dir) {
        listBox.append(el("button", { class: "li", onclick: () => { App.fileStack = [...App.fileStack, { name: it.name, url: it.url }]; App.fileStack._scope = App.fileScope; render(); } },
          el("span", { class: "ic", style: "color:var(--accent)", html: svg(I.folder) }),
          el("span", { class: "bd" }, el("span", { class: "r1" }, el("b", {}, it.name))),
          el("span", { class: "chev", html: svg(I.chev) })));
      } else {
        const meta = [fmtSize(it.size), it.mtime ? fmtDate(Date.parse(it.mtime) / 1000) : ""].filter(Boolean).join(" · ");
        listBox.append(el("button", { class: "li", onclick: () => openWebdavFile(it, imgs) },
          el("span", { class: "ic", html: svg(I.file) }),
          el("span", { class: "bd" }, el("span", { class: "r1" }, el("b", {}, it.name)), el("span", { class: "r2" }, meta)),
          el("button", { class: "btn ghost icon", title: "Herunterladen", onclick: ev => { ev.stopPropagation(); downloadWebdavFile(ev, it); } }, el("span", { html: svg(I.down) }))));
      }
    }
  }
  render();
};

async function downloadWebdavFile(ev, it) {
  const btn = ev.currentTarget; const old = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; btn.disabled = true;
  try { saveBlob(await webdav.getBlob(it.url), it.name); }
  catch (err) { toast("Download fehlgeschlagen: " + err.message, "err"); }
  finally { btn.innerHTML = old; btn.disabled = false; }
}

async function openWebdavFile(it, siblingImgs) {
  if (isImage(it.name)) {
    const idx = Math.max(0, siblingImgs.findIndex(x => x.url === it.url));
    return openBlobLightbox(siblingImgs, idx);
  }
  if (isPdf(it.name)) {
    const c = $("#content");
    c.innerHTML = `<div class="center-load"><span class="spin"></span> PDF wird geladen…</div>`;
    try {
      const blob = await webdav.getBlob(it.url);
      const u = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const v = el("div", { class: "view" },
        el("button", { class: "btn ghost", style: "margin-bottom:12px", onclick: () => go("files") }, el("span", { html: svg(I.back) }), "Zurück"),
        el("iframe", { src: u, style: "width:100%;height:calc(100vh - 160px);border:1px solid var(--border);border-radius:12px" }));
      c.innerHTML = ""; c.append(v);
    } catch (err) { toast("Kann PDF nicht öffnen: " + err.message, "err"); go("files"); }
    return;
  }
  try { toast("Download startet…"); saveBlob(await webdav.getBlob(it.url), it.name); }
  catch (err) { toast("Download fehlgeschlagen: " + err.message, "err"); }
}

/* Lightbox für WebDAV-Bilder (per BasicAuth als Blob geladen). */
async function webdavImgUrl(url) {
  let u = imgCache.get(url);
  if (!u) { u = URL.createObjectURL(await webdav.getBlob(url)); imgCache.set(url, u); }
  return u;
}
function openBlobLightbox(imgs, idx) {
  let i = idx;
  const lb = el("div", { class: "lightbox" });
  const nameEl = el("span", { class: "lbn" }, imgs[i].name);
  const bar = el("div", { class: "lb-bar" }, nameEl,
    el("button", { class: "btn ghost icon", title: "Herunterladen", onclick: async () => { try { saveBlob(await webdav.getBlob(imgs[i].url), imgs[i].name); } catch (e) { toast(e.message, "err"); } } }, el("span", { html: svg(I.down) })),
    el("button", { class: "btn ghost icon", onclick: () => close() }, el("span", { html: svg(I.x) })));
  const imgWrap = el("div", { style: "display:grid;place-items:center" });
  lb.append(bar, imgWrap);
  if (imgs.length > 1) lb.append(el("button", { class: "lb-nav prev", onclick: () => nav(-1) }, "‹"), el("button", { class: "lb-nav next", onclick: () => nav(1) }, "›"));
  document.body.append(lb);
  const key = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") nav(-1); else if (e.key === "ArrowRight") nav(1); };
  document.addEventListener("keydown", key);
  lb.addEventListener("click", e => { if (e.target === lb || e.target === imgWrap) close(); });
  function close() { lb.remove(); document.removeEventListener("keydown", key); }
  function nav(d) { i = (i + d + imgs.length) % imgs.length; show(); }
  async function show() {
    nameEl.textContent = imgs[i].name;
    imgWrap.innerHTML = '<span class="spin" style="border-top-color:#fff"></span>';
    try {
      const u = await webdavImgUrl(imgs[i].url);
      const img = el("img", { alt: imgs[i].name });
      img.onload = () => { imgWrap.innerHTML = ""; imgWrap.append(img); };
      img.src = u;
    } catch (_) { imgWrap.innerHTML = '<span style="color:#fff">Bild kann nicht geladen werden</span>'; }
  }
  show();
}

/* ================================================================
 *  Kalender (calendar.ics je Bereich via WebDAV, rein im Client)
 * ================================================================ */
views.calendar = async (c) => {
  const view = el("div", { class: "view" });
  if (!webdav.available()) {
    view.append(emptyBox(I.calendar,
      'Der Kalender benötigt dein Passwort (WebDAV).\nMelde dich mit „Angemeldet bleiben" an, dann erscheinen die Termine.'));
    c.innerHTML = ""; c.append(view); return;
  }

  const areas = [{ login: activeAcc.email, label: "Persönlich" }];
  for (const g of (S.groups || [])) areas.push({ login: g.login, label: g.name_hr || g.login });

  view.append(el("div", { class: "section-h" }, "Kommende Termine"));
  const listBox = el("div", { class: "list" });
  view.append(listBox);
  listBox.innerHTML = `<div class="center-load"><span class="spin"></span> Kalender werden geladen…</div>`;
  c.innerHTML = ""; c.append(view);

  let all = [];
  const errs = [];
  await Promise.all(areas.map(async a => {
    const url = "https://www.lernsax.de/webdav.php/" + encodeURIComponent(a.login) + "/calendar.ics";
    try {
      const txt = await webdav.getText(url);
      for (const ev of parseICS(txt)) all.push({ ...ev, area: a.label, color: avColor(a.login) });
    } catch (e) { if (!/404/.test(e.message)) errs.push(a.label + ": " + e.message); }
  }));

  const since = new Date(); since.setHours(0, 0, 0, 0);
  all = all.filter(e => e.start && e.start >= since).sort((a, b) => a.start - b.start).slice(0, 300);

  listBox.innerHTML = "";
  if (errs.length) listBox.append(el("div", { class: "muted-note" }, errs.join(" · ")));
  if (!all.length) { listBox.append(emptyBox(I.calendar, "Keine kommenden Termine.")); return; }

  let lastDay = "";
  for (const e of all) {
    const day = e.start.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
    if (day !== lastDay) { listBox.append(el("div", { class: "cal-day" }, day)); lastDay = day; }
    const time = e.allDay ? "ganztägig" : e.start.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const meta = [e.location, e.area].filter(Boolean).join(" · ");
    listBox.append(el("div", { class: "li cal", title: e.description || "" },
      el("span", { class: "cal-dot", style: `background:${e.color}` }),
      el("span", { class: "cal-time" }, time),
      el("span", { class: "bd" },
        el("span", { class: "r1" }, el("b", {}, e.summary)),
        meta ? el("span", { class: "r2" }, meta) : null)));
  }
};

/* ================================================================
 *  Aufgaben (object "tasks")
 * ================================================================ */
views.tasks = async (c) => {
  const view = el("div", { class: "view" });
  view.append(el("div", { class: "section-h" }, "Aufgaben"));
  const listBox = el("div", { class: "list" }); view.append(listBox);
  listBox.innerHTML = `<div class="center-load"><span class="spin"></span> Aufgaben werden geladen…</div>`;
  c.innerHTML = ""; c.append(view);

  let entries;
  try { entries = await api.tasks.list(S); }
  catch (e) { listBox.innerHTML = ""; listBox.append(el("div", { class: "err-box" }, e.message)); return; }

  const tDate = e => { const n = +(e.due_date || e.date || e.created || e.created_date || 0); return n ? new Date(n > 1e11 ? n : n * 1000) : null; };
  const tDone = e => e.completed === true || e.completed === 1 || e.completed === "1" || e.done === true || e.status === "completed" || +e.completed_date > 0;
  entries = [...entries].sort((a, b) => (tDone(a) - tDone(b)) || ((tDate(a)?.getTime() || Infinity) - (tDate(b)?.getTime() || Infinity)));

  listBox.innerHTML = "";
  if (!entries.length) { listBox.append(emptyBox(I.tasks, "Keine Aufgaben.")); return; }
  for (const e of entries) {
    const title = e.title || e.name || e.subject || e.text || "Aufgabe";
    const desc = clampText(e.description || e.text || e.body || "", 140);
    const d = tDate(e), isDone = tDone(e);
    listBox.append(el("div", { class: "li task" + (isDone ? " done" : "") },
      el("span", { class: "task-check" + (isDone ? " on" : ""), html: isDone ? svg(I.check) : "" }),
      el("span", { class: "bd" },
        el("span", { class: "r1" }, el("b", {}, title), d ? el("time", {}, d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })) : null),
        desc ? el("span", { class: "r2" }, desc) : null)));
  }
};

/* ================================================================
 *  Notizen (object "notes")
 * ================================================================ */
views.notes = async (c) => {
  const view = el("div", { class: "view" });
  view.append(el("div", { class: "section-h" }, "Notizen"));
  const listBox = el("div", { class: "list" }); view.append(listBox);
  listBox.innerHTML = `<div class="center-load"><span class="spin"></span> Notizen werden geladen…</div>`;
  c.innerHTML = ""; c.append(view);

  let entries;
  try { entries = await api.notes.list(S); }
  catch (e) { listBox.innerHTML = ""; listBox.append(el("div", { class: "err-box" }, e.message)); return; }

  const nDate = e => { const n = +(e.date || e.created || e.created_date || e.modified || 0); return n ? new Date(n > 1e11 ? n : n * 1000) : null; };
  entries = [...entries].sort((a, b) => (nDate(b)?.getTime() || 0) - (nDate(a)?.getTime() || 0));

  listBox.innerHTML = "";
  if (!entries.length) { listBox.append(emptyBox(I.note, "Keine Notizen.")); return; }
  for (const e of entries) {
    const title = e.title || e.name || e.subject || "";
    const text = e.text || e.description || e.body || "";
    const d = nDate(e);
    listBox.append(el("div", { class: "li note-li", title: text },
      el("span", { class: "ni", html: svg(I.note) }),
      el("span", { class: "bd" },
        el("span", { class: "r1" }, el("b", {}, title || clampText(text, 60) || "Notiz"), d ? el("time", {}, fmtDate(Math.floor(d.getTime() / 1000))) : null),
        (title && text) ? el("span", { class: "r2" }, clampText(text, 140)) : null)));
  }
};

/* ================================================================
 *  Fotoalben (Galerie über Bilddateien der Dateiablage je Klasse)
 * ================================================================ */
views.photos = async (c, force) => {
  const scopes = scopeOptions();
  if (!App.photoScope || !scopes.find(s => s.key === App.photoScope)) App.photoScope = scopes[0].key;
  const view = el("div", { class: "view" });
  const chips = el("div", { class: "chip-row" });
  for (const s of scopes) chips.append(el("button", { class: "chip" + (s.key === App.photoScope ? " active" : ""), onclick: () => { App.photoScope = s.key; App.photoAlbum = null; go("photos"); } }, s.label));
  view.append(chips);
  const note = el("div", {}); view.append(note);
  const body = el("div", {}); view.append(body);
  body.innerHTML = `<div class="center-load"><span class="spin"></span> Fotoalben werden geladen…</div>`;
  c.innerHTML = ""; c.append(view);

  const group = App.photoScope === "__personal__" ? undefined : App.photoScope;
  const pkey = x => x.id || x.full || x.name;
  let albumList = null;
  let proxyErr = null;

  // 1) Echte Fotoalben über den wws-Proxy (nur self-hosted/Server; braucht Gruppe)
  if (group) {
    const grp = (S.groups || []).find(g => g.login === group);
    const roomName = grp && (grp.name_hr || grp.name);
    if (roomName) {
      try {
        const autologinUrl = await api.wws.autologinUrl(S);
        const res = await fetch("api/images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autologinUrl, roomName }) });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.albums) && data.albums.length) {
            albumList = data.albums.map((a, i) => ({ id: "wws:" + i, name: a.name, imgs: (a.photos || []).map(p => ({ full: p.full, thumb: p.thumb || p.full, name: p.name || "Bild" })) }));
            note.append(el("div", { class: "muted-note" }, "Echte Fotoalben (über den Server-Proxy)."));
          }
        } else if (res.status !== 404) {
          // echter Proxy-Fehler (nicht „kein Endpoint" wie auf GitHub Pages) → für Debug zeigen
          try { proxyErr = (await res.json()).error; } catch (_) { proxyErr = "Proxy " + res.status; }
        }
      } catch (_) { /* Proxy nicht erreichbar (z. B. GitHub Pages) → Fallback */ }
    }
  }

  // 2) Fallback: Bilddateien aus der Dateiablage (rein über JSON-RPC, auch auf GitHub Pages)
  if (!albumList) {
    if (proxyErr) note.append(el("div", { class: "muted-note" }, "Fotoalben-Proxy: " + proxyErr));
    let entries;
    try { entries = await loadEntries(App.photoScope, force); }
    catch (e) { body.innerHTML = ""; body.append(el("div", { class: "err-box" }, e.message)); return; }
    const byId = new Map(entries.map(e => [e.id, e]));
    const images = entries.filter(e => e.type === "file" && isImage(e.name));
    if (!images.length) {
      body.innerHTML = "";
      body.append(emptyBox(I.photo, group
        ? "Keine Fotoalben gefunden.\nEchte Alben erscheinen nur mit dem mitgelieferten Server (Proxy);\nohne Server werden Bilder aus der Dateiablage angezeigt."
        : "Keine Bilder in diesem Bereich gefunden."));
      return;
    }
    if (group) note.append(el("div", { class: "muted-note" }, "Bilder aus der Dateiablage (echte Fotoalben nur mit Server/Proxy)."));
    const map = new Map();
    for (const img of images) {
      const pid = img.parent_id || "root";
      if (!map.has(pid)) map.set(pid, { id: pid, name: byId.get(pid)?.name || scopes.find(s => s.key === App.photoScope).label, imgs: [] });
      map.get(pid).imgs.push(img);
    }
    albumList = [...map.values()].sort((a, b) => b.imgs.length - a.imgs.length);
  }

  const albums = new Map(albumList.map(a => [a.id, a]));

  function renderAlbums() {
    body.innerHTML = "";
    const grid = el("div", { class: "album-grid" });
    for (const al of albumList) {
      const cover = el("div", { class: "cover", html: svg(I.photo) });
      grid.append(el("button", { class: "album", onclick: () => { App.photoAlbum = al.id; renderPhotos(al); } }, cover,
        el("span", { class: "cap" }, el("b", {}, al.name), el("span", {}, al.imgs.length + (al.imgs.length > 1 ? " Bilder" : " Bild")))));
      lazyImage(cover, group, al.imgs[0]);
    }
    body.append(grid);
  }

  function renderPhotos(al) {
    body.innerHTML = "";
    const selected = new Set();
    let selectMode = false;

    const toolbar = el("div", { class: "toolbar" });
    const back = el("button", { class: "btn ghost", onclick: () => { App.photoAlbum = null; renderAlbums(); } }, el("span", { html: svg(I.back) }), al.name);
    toolbar.append(back, el("span", { class: "grow" }));
    const zipAllBtn = el("button", { class: "btn", onclick: () => downloadImagesAsZip(al.imgs, group, (al.name || "album") + ".zip", zipAllBtn) }, el("span", { html: svg(I.zip) }), "Album als ZIP");
    const selBtn = el("button", { class: "btn ghost", onclick: () => toggleSelect() }, el("span", { html: svg(I.check) }), "Auswählen");
    toolbar.append(zipAllBtn, selBtn);
    body.append(toolbar);

    const grid = el("div", { class: "photo-grid" }); body.append(grid);
    const cells = [];
    al.imgs.forEach((img, i) => {
      const check = el("span", { class: "sel-check hidden", html: svg(I.check) });
      const cell = el("div", { class: "photo" }, check);
      cell.onclick = () => {
        if (selectMode) { toggleCell(img, cell); }
        else openLightbox(al.imgs, i, group);
      };
      grid.append(cell); cells.push({ img, cell, check });
      lazyImage(cell, group, img);
    });

    function toggleCell(img, cell) {
      const k = pkey(img);
      if (selected.has(k)) { selected.delete(k); cell.classList.remove("sel"); }
      else { selected.add(k); cell.classList.add("sel"); }
      updateToolbar();
    }
    function toggleSelect() {
      selectMode = !selectMode;
      grid.classList.toggle("selecting", selectMode);
      cells.forEach(({ check }) => check.classList.toggle("hidden", !selectMode));
      if (!selectMode) { selected.clear(); cells.forEach(({ cell }) => cell.classList.remove("sel")); }
      updateToolbar();
    }
    function updateToolbar() {
      toolbar.innerHTML = "";
      if (!selectMode) { toolbar.append(back, el("span", { class: "grow" }), zipAllBtn, selBtn); return; }
      const n = selected.size;
      const allBtn = el("button", { class: "btn ghost", onclick: () => { const all = n < al.imgs.length; selected.clear(); cells.forEach(({ img, cell }) => { if (all) { selected.add(pkey(img)); cell.classList.add("sel"); } else cell.classList.remove("sel"); }); updateToolbar(); } },
        n < al.imgs.length ? "Alle" : "Keine");
      const cancel = el("button", { class: "btn ghost", onclick: toggleSelect }, el("span", { html: svg(I.x) }), "Abbrechen");
      const zipSel = el("button", { class: "btn primary" + (n ? "" : " "), onclick: () => { if (!n) return toast("Keine Bilder ausgewählt"); const sel = al.imgs.filter(x => selected.has(pkey(x))); downloadImagesAsZip(sel, group, (al.name || "auswahl") + "-auswahl.zip", zipSel); } },
        el("span", { html: svg(I.zip) }), `ZIP (${n})`);
      if (!n) zipSel.setAttribute("disabled", "");
      toolbar.append(cancel, el("span", { class: "grow" }), allBtn, zipSel);
    }
  }

  if (App.photoAlbum && albums.has(App.photoAlbum)) renderPhotos(albums.get(App.photoAlbum));
  else renderAlbums();
};

/* ---------- Bilder laden (Thumbnails via Vorschau-URL, sonst Blob) ---------- */
const imgCache = new Map(); // id -> objectURL (volles Bild)
function lazyImage(container, group, entry) {
  if (!entry) return;
  const io = new IntersectionObserver((ents, obs) => {
    ents.forEach(async en => {
      if (!en.isIntersecting) return; obs.disconnect();
      // Proxy-Foto: direkte d.lernsax.de-URL (CORS offen) – kein Auth/Blob nötig.
      // Vollbild statt 48px-Mini, damit die Vorschau nicht pixelig ist.
      if (entry.full || entry.thumb) {
        const im = el("img", { alt: entry.name, loading: "lazy" });
        im.onerror = () => { container.innerHTML = svg(I.photo); };
        container.innerHTML = ""; container.append(im);
        im.src = entry.full || entry.thumb;
        return;
      }
      const img = el("img", { alt: entry.name, loading: "lazy" });
      let fellBack = false;
      img.onerror = async () => {
        if (fellBack) { return; } fellBack = true;
        try { let u = imgCache.get(entry.id); if (!u) { u = URL.createObjectURL(await fetchFileBlob(group, entry)); imgCache.set(entry.id, u); } img.src = u; }
        catch (_) { container.innerHTML = svg(I.photo); }
      };
      container.innerHTML = ""; container.append(img);
      try { const purl = await api.files.previewUrl(S, group, entry.id); if (purl) img.src = purl; else img.onerror(); }
      catch (_) { img.onerror(); }
    });
  }, { rootMargin: "300px" });
  io.observe(container);
}

/* ---------- ZIP-Download eines Albums / einer Auswahl ---------- */
async function downloadImagesAsZip(imgs, group, zipName, btn) {
  const label = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; }
  const used = new Set();
  const files = [];
  let done = 0, failed = 0;
  for (const img of imgs) {
    if (btn) btn.innerHTML = `<span class="spin"></span> ${done + 1}/${imgs.length}`;
    try {
      const blob = img.full ? await (await fetch(img.full)).blob() : await fetchFileBlob(group, img);
      files.push({ name: uniqueName(img.name, used), data: new Uint8Array(await blob.arrayBuffer()) });
    } catch (_) { failed++; }
    done++;
  }
  if (!files.length) { toast("Keine Bilder konnten geladen werden", "err"); if (btn) { btn.disabled = false; btn.innerHTML = label; } return; }
  if (btn) btn.innerHTML = `<span class="spin"></span> ZIP wird gepackt…`;
  try {
    const zip = buildZip(files);
    saveBlob(zip, zipName);
    toast(failed ? `${files.length} Bilder gepackt, ${failed} fehlgeschlagen` : `${files.length} Bilder als ZIP geladen`, failed ? "" : "ok");
  } catch (e) { toast("ZIP fehlgeschlagen: " + e.message, "err"); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
}

/* ---------- Lightbox ---------- */
function openLightbox(imgs, idx, group) {
  let i = idx;
  const lb = el("div", { class: "lightbox" });
  const nameEl = el("span", { class: "lbn" }, imgs[i].name);
  const bar = el("div", { class: "lb-bar" }, nameEl,
    el("button", { class: "btn ghost icon", title: "Herunterladen", onclick: async () => { try { saveBlob(imgs[i].full ? await (await fetch(imgs[i].full)).blob() : await fetchFileBlob(group, imgs[i]), imgs[i].name); } catch (e) { toast(e.message, "err"); } } }, el("span", { html: svg(I.down) })),
    el("button", { class: "btn ghost icon", onclick: () => close() }, el("span", { html: svg(I.x) })));
  const imgWrap = el("div", { style: "display:grid;place-items:center" });
  lb.append(bar, imgWrap);
  if (imgs.length > 1) {
    lb.append(el("button", { class: "lb-nav prev", onclick: () => nav(-1) }, "‹"), el("button", { class: "lb-nav next", onclick: () => nav(1) }, "›"));
  }
  document.body.append(lb);
  const key = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") nav(-1); else if (e.key === "ArrowRight") nav(1); };
  document.addEventListener("keydown", key);
  lb.addEventListener("click", e => { if (e.target === lb || e.target === imgWrap) close(); });
  function close() { lb.remove(); document.removeEventListener("keydown", key); }
  function nav(d) { i = (i + d + imgs.length) % imgs.length; show(); }
  async function show() {
    nameEl.textContent = imgs[i].name;
    imgWrap.innerHTML = '<span class="spin" style="border-top-color:#fff"></span>';
    const entry = imgs[i];
    const img = el("img", { alt: entry.name });
    img.onload = () => { imgWrap.innerHTML = ""; imgWrap.append(img); };
    // Proxy-Foto: direkte d.lernsax.de-URL
    if (entry.full) {
      img.onerror = () => { imgWrap.innerHTML = '<span style="color:#fff">Bild kann nicht geladen werden</span>'; };
      img.src = entry.full;
      return;
    }
    let fellBack = false;
    img.onerror = async () => {
      if (fellBack) { imgWrap.innerHTML = '<span style="color:#fff">Bild kann nicht geladen werden</span>'; return; } fellBack = true;
      try { let u = imgCache.get(entry.id); if (!u) { u = URL.createObjectURL(await fetchFileBlob(group, entry)); imgCache.set(entry.id, u); } img.src = u; }
      catch (_) { imgWrap.innerHTML = '<span style="color:#fff">Bild kann nicht geladen werden</span>'; }
    };
    try { const url = await api.files.downloadUrl(S, group, entry.id); if (url) img.src = url; else img.onerror(); }
    catch (_) { img.onerror(); }
  }
  show();
}
